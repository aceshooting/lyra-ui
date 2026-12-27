import { isMainModule } from './is-main-module.mjs';

import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { visitAst } from './lib/ast.mjs';
import {
  assertStyleTemplateRewrite,
  collectStyleTemplates,
  createCssChunkLexer,
  isNestedStyleTemplate,
  opensUrlToken,
  parseCssModule,
} from './lib/css-template-lexer.mjs';

const requireFromWorkspace = createRequire(new URL('../../../package.json', import.meta.url));
const requireFromVite = createRequire(requireFromWorkspace.resolve('vite'));
const { transform: transformCss } = requireFromVite('lightningcss');

// `>` and `~` are selector combinators or media range operators, never value arithmetic (unlike `+`).
const ATTRIBUTE_IDENTIFIER = /^-?[A-Za-z_][A-Za-z0-9_-]*$/u;
const SPACE_AFTER_OPTIONAL = new Set(['{', '}', ';', ',', '(', ':', '>', '~']);
const SPACE_BEFORE_OPTIONAL = new Set(['{', '}', ';', ',', ')', '>', '~', '!']);

/** Collapses CSS whitespace runs and drops the ones punctuation makes redundant, retaining strings,
 *  unquoted URLs, escapes, and expressions. */
export function collapseCssWhitespaceChunks(chunks) {
  const lexer = createCssChunkLexer({ trackUrlQuotes: true });
  // Custom property values keep their authored whitespace (their text is observable through
  // getPropertyValue), as the full stylesheet minifier does. `declaration` holds the text since the
  // last block or declaration boundary, with NUL standing in for an interpolation.
  let declaration = '';
  let customValue = false;
  let customDepth = 0;

  return chunks.map((source, chunkIndex) => {
    if (chunkIndex > 0 && !customValue) declaration += '\u0000';
    let output = '';
    let index = 0;
    // Output length just after the latest escape: an escaped character is identifier text.
    let escapedEnd = -1;
    // Output length just after the colon that opened the current custom property value.
    let customStart = -1;
    while (index < source.length) {
      const character = source[index];

      if (character === '\\') {
        output += character;
        index += 1;
        if (index < source.length) output += source[index++];
        escapedEnd = output.length;
        lexer.lastCharacter = output.at(-1) ?? lexer.lastCharacter;
        continue;
      }

      if (lexer.stepActiveContext(character)) {
        output += character;
        index += 1;
        continue;
      }

      if (character === '\'' || character === '"') {
        // An attribute selector value that is a plain identifier needs no quotes: [part='x'].
        const close = !customValue && output.at(-1) === '=' && escapedEnd !== output.length
          ? source.indexOf(character, index + 1) : -1;
        const value = close > index ? source.slice(index + 1, close) : '';
        if (source[close + 1] === ']' && ATTRIBUTE_IDENTIFIER.test(value)) {
          output += value;
          index = close + 1;
          lexer.lastCharacter = value.at(-1);
          continue;
        }
        output += character;
        index += 1;
        lexer.enterString(character);
        continue;
      }

      if (
        (character === 'u' || character === 'U') &&
        opensUrlToken(source, index, lexer.lastCharacter)
      ) {
        output += source.slice(index, index + 4);
        index += 4;
        lexer.enterUrl('(');
        continue;
      }

      if (/\s/u.test(character)) {
        do index += 1;
        while (index < source.length && /\s/u.test(source[index]));
        // A run after a block, declaration, list or argument opener/separator, or before a
        // closer/separator, never separates two tokens. Runs that touch an interpolation stay, since
        // the interpolated text could need them.
        const previous = output.at(-1);
        const next = source[index];
        // A custom property whose whole value is one space (`--on: ;`, the space-toggle idiom) keeps
        // it: an empty value is invalid in engines without empty custom property support.
        const emptyValue = previous === ':' && (next === undefined || next === ';' || next === '}');
        const insideCustomValue = customValue && !(previous === ':' && output.length === customStart);
        if (!emptyValue && !insideCustomValue && ((previous !== undefined && escapedEnd !== output.length && SPACE_AFTER_OPTIONAL.has(previous)) ||
          (next !== undefined && SPACE_BEFORE_OPTIONAL.has(next)))) continue;
        output += ' ';
        lexer.lastCharacter = ' ';
        continue;
      }

      // A comment is copied as is and takes no part in declaration tracking.
      if (character === '/' && source[index + 1] === '*') {
        const end = source.indexOf('*/', index + 2);
        const stop = end < 0 ? source.length : end + 2;
        output += source.slice(index, stop);
        index = stop;
        lexer.lastCharacter = output.at(-1);
        continue;
      }
      if (customValue) {
        if (character === '(' || character === '[' || character === '{') customDepth += 1;
        else if ((character === ')' || character === ']') && customDepth > 0) customDepth -= 1;
        else if ((character === ';' || character === '}') && customDepth === 0) {
          customValue = false;
          declaration = '';
        }
        else if (character === '}') customDepth -= 1;
      } else if (character === '{' || character === ';' || character === '}') {
        declaration = '';
      } else if (character === ':' && /(?:^|\u0000)\s*-[\w-]*$|^\s*--[\w-]+$/u.test(declaration)) {
        customValue = true;
        customDepth = 0;
        customStart = output.length + 1;
      } else {
        declaration += character;
      }
      // The last declaration of a block needs no terminator.
      if (character === '}' && output.at(-1) === ';' && escapedEnd !== output.length) output = output.slice(0, -1);
      output += character;
      index += 1;
      lexer.lastCharacter = character;
    }
    return output;
  });
}

function minifyStylesheet(source, filename) {
  return transformCss({
    code: Buffer.from(source),
    drafts: { customMedia: true, nesting: true },
    filename,
    minify: true,
  }).code.toString();
}

function encodeTemplateChunk(cooked) {
  return cooked.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');
}

/** Compacts CSS template text without touching the surrounding JavaScript or interpolations. */
/**
 * Module-level style fragments other than a component's own `styles` (`const x = css\`...\``,
 * `const x = unsafeCSS(...)`) and frozen literal tables (`const x = Object.freeze({...})`).
 * Bundlers cannot drop an unused tagged template or call, so each shipped in every bundle importing
 * its module even when nothing used it. Wrapping the
 * initializer in a pure immediately invoked arrow keeps its evaluation order and value, and lets a
 * bundler drop it when unused. Runs after JavaScript compaction, which would inline the wrapper.
 */
/** Whether evaluating `node` can neither observe nor change anything outside the value it builds. */
function isInert(node) {
  switch (node?.type) {
    case 'Literal':
    case 'Identifier':
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return true;
    case 'TemplateLiteral':
      return node.expressions.every(isInert);
    case 'UnaryExpression':
      return node.operator !== 'delete' && isInert(node.argument);
    case 'ArrayExpression':
      return node.elements.every((element) => element === null || isInert(element));
    case 'ObjectExpression':
      return node.properties.every((property) => property.type === 'Property' &&
        (!property.computed || property.key.type === 'Literal') && isInert(property.value));
    default:
      return isFrozenLiteral(node);
  }
}

/** `Object.freeze()` of a fresh literal: freezing an object nothing else can reach is unobservable. */
function isFrozenLiteral(node) {
  return node?.type === 'CallExpression' && node.arguments.length === 1 &&
    node.callee.type === 'MemberExpression' && !node.callee.computed &&
    node.callee.object.type === 'Identifier' && node.callee.object.name === 'Object' &&
    node.callee.property.name === 'freeze' &&
    (node.arguments[0].type === 'ObjectExpression' || node.arguments[0].type === 'ArrayExpression') &&
    isInert(node.arguments[0]);
}

/**
 * The shared helpers that module-level style fragments call. Each only builds CSS text from its
 * arguments. A fragment calling anything else is kept whole, so a new pure helper belongs here.
 */
export const PURE_STYLE_HELPERS = new Set([
  'activeFill',
  'activeFillTowardText',
  'activeTint',
  'disclosureChevron',
  'forcedColorsInteractiveOutline',
  'forcedColorsPart',
  'formControlLabelTypography',
  'formControlTouchFontFloor',
  'glassSurfaceRules',
  'highlightToneStyles',
  'hoverFill',
  'hoverFillTowardText',
  'hoverTint',
  'nativeSelectOption',
  'themedScrollbar',
  'webkitSearchInputReset',
]);
const PURE_ARRAY_METHODS = new Set(['filter', 'join', 'map']);

/** Every name a binding pattern introduces. */
function bindPattern(pattern, names) {
  if (!pattern) return names;
  if (pattern.type === 'Identifier') names.add(pattern.name);
  else if (pattern.type === 'ObjectPattern') pattern.properties.forEach((property) => bindPattern(property.value ?? property.argument, names));
  else if (pattern.type === 'ArrayPattern') pattern.elements.forEach((element) => bindPattern(element, names));
  else if (pattern.type === 'AssignmentPattern') bindPattern(pattern.left, names);
  else if (pattern.type === 'RestElement') bindPattern(pattern.argument, names);
  return names;
}

/**
 * The top-level bindings of a module: the names it declares itself, its imports (local name to
 * imported name and whether Lit exports it), and its functions by name.
 */
function moduleBindings(program) {
  const declared = new Set();
  const imports = new Map();
  const functions = new Map();
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const lit = /^(?:lit|@lit\/reactive-element)(?:\/|$)/u.test(statement.source.value);
      for (const specifier of statement.specifiers) {
        imports.set(specifier.local.name, { lit, imported: specifier.imported?.name ?? specifier.imported?.value });
      }
      continue;
    }
    const declaration = statement.declaration ?? statement;
    if (declaration.type === 'VariableDeclaration') {
      for (const { id, init } of declaration.declarations) {
        bindPattern(id, declared);
        if (declaration.kind === 'const' && id.type === 'Identifier' &&
          ['ArrowFunctionExpression', 'FunctionExpression'].includes(init?.type)) functions.set(id.name, init);
      }
    } else if (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') {
      bindPattern(declaration.id, declared);
      if (declaration.type === 'FunctionDeclaration' && declaration.id) functions.set(declaration.id.name, declaration);
    }
  }
  return { declared, imports, functions, locals: new Set(), judging: new Set() };
}

/** Names a function binds: its parameters and every declaration inside it. */
function functionBindings(fn) {
  const names = new Set();
  fn.params.forEach((param) => bindPattern(param, names));
  if (fn.type !== 'ArrowFunctionExpression' && fn.id) names.add(fn.id.name);
  visitAst(fn.body, (node) => {
    if (node.type === 'VariableDeclarator') bindPattern(node.id, names);
    if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) names.add(node.id.name);
    if (node.type === 'CatchClause') bindPattern(node.param, names);
  });
  return names;
}

/** Whether `name` here means the global or Lit binding of that name, not a local or other import. */
function meansGlobal(name, scope, fromLit = false) {
  if (scope.locals.has(name) || scope.declared.has(name)) return false;
  const imported = scope.imports.get(name);
  return !imported || (fromLit && imported.lit && imported.imported === name);
}

const isLitHelper = (callee, name, scope) =>
  callee.type === 'Identifier' && callee.name === name && meansGlobal(name, scope, true);

/** A listed style helper, called by its own name: not declared here, and imported under that name. */
function isStyleHelper(callee, scope) {
  if (callee.type !== 'Identifier' || !PURE_STYLE_HELPERS.has(callee.name)) return false;
  if (scope.locals.has(callee.name) || scope.declared.has(callee.name)) return false;
  const imported = scope.imports.get(callee.name);
  return !imported || imported.imported === callee.name;
}

/** A call of a function of this module is as pure as its parameters and body; a recursive one is not judged. */
function isPureLocalCall(callee, scope) {
  if (callee.type !== 'Identifier' || scope.locals.has(callee.name)) return false;
  const declaration = scope.functions.get(callee.name);
  if (!declaration || scope.judging.has(callee.name)) return false;
  return isPureStyleValue(declaration, { ...scope, locals: new Set(), judging: new Set([...scope.judging, callee.name]) });
}

/** A callback an array method runs right away: written inline (judged with its body), or a pure function. */
const isPureCallback = (callback, scope) =>
  ['ArrowFunctionExpression', 'FunctionExpression'].includes(callback?.type) ||
  isStyleHelper(callback ?? {}, scope) || isPureLocalCall(callback ?? {}, scope);

/**
 * Whether evaluating `node` only builds a value: no write, and no call but the ones known or
 * seen to be pure. Function bodies are judged too, since a callback or an invoked function runs
 * right here; their own bindings hide the module's names inside them.
 */
function isPureStyleValue(node, scope) {
  if (node == null || typeof node !== 'object') return true;
  if (Array.isArray(node)) return node.every((child) => isPureStyleValue(child, scope));
  if (['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration'].includes(node.type)) {
    const inner = { ...scope, locals: new Set([...scope.locals, ...functionBindings(node)]) };
    return isPureStyleValue([node.params, node.body], inner);
  }
  if (['AssignmentExpression', 'UpdateExpression', 'AwaitExpression', 'YieldExpression', 'NewExpression',
    'ImportExpression', 'ThrowStatement'].includes(node.type)) return false;
  if (node.type === 'UnaryExpression' && node.operator === 'delete') return false;
  if (node.type === 'TaggedTemplateExpression' && !isLitHelper(node.tag, 'css', scope)) return false;
  if (node.type === 'CallExpression') {
    const { callee } = node;
    const arrayMethod = callee.type === 'MemberExpression' && !callee.computed && PURE_ARRAY_METHODS.has(callee.property.name);
    const pure = isLitHelper(callee, 'unsafeCSS', scope) || isStyleHelper(callee, scope) ||
      (arrayMethod && (callee.property.name === 'join' || isPureCallback(node.arguments[0], scope))) ||
      (meansGlobal('Object', scope) && isFrozenLiteral(node)) ||
      isPureLocalCall(callee, scope);
    if (!pure) return false;
  }
  return Object.entries(node).every(([key, value]) => key === 'parent' || isPureStyleValue(value, scope));
}

function droppableFragmentInitializers(program) {
  const found = [];
  const scope = moduleBindings(program);
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
    for (const variable of declaration.declarations) {
      const init = variable.init;
      if (variable.id.type !== 'Identifier' || variable.id.name === 'styles' || !init) continue;
      const isFragment = (init.type === 'TaggedTemplateExpression' && isLitHelper(init.tag, 'css', scope)) ||
        (init.type === 'CallExpression' && isLitHelper(init.callee, 'unsafeCSS', scope));
      if (isFragment ? isPureStyleValue(init, scope) : meansGlobal('Object', scope) && isFrozenLiteral(init)) found.push(init);
    }
  }
  return found;
}

const FORCED_COLORS_MODULE = 'internal/forced-colors.styles.js';
const FORCED_COLORS_HELPER = /^forcedColors(?:Part|InsetFocus|Divider|HoverOutline|InteractiveOutline)$/u;
const NOT_LITERAL = Symbol('not literal');

/** The value of a literal argument (text, boolean, or a flat object of them), else NOT_LITERAL. */
function literalValue(node) {
  if (node.type === 'Literal' && ['string', 'boolean'].includes(typeof node.value)) return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  if (node.type === 'UnaryExpression' && node.operator === '!' && node.argument.type === 'Literal') return !node.argument.value;
  if (node.type !== 'ObjectExpression') return NOT_LITERAL;
  const result = {};
  for (const property of node.properties) {
    if (property.type !== 'Property' || property.computed || property.key.type !== 'Identifier') return NOT_LITERAL;
    const value = literalValue(property.value);
    if (value === NOT_LITERAL) return NOT_LITERAL;
    result[property.key.name] = value;
  }
  return result;
}

export function expandForcedColors(source, helpers, filename = 'module.js') {
  return expandStyleCalls(source, helpers, filename, 'forced-colors.styles.js', FORCED_COLORS_HELPER);
}

/**
 * Write calls with literal arguments into the interpolating template. This keeps small
 * declaration groups out of the runtime and avoids shipping the forced-color selector parser.
 * Outside a template a static call becomes a template of its own. Dynamic arguments stay.
 */
function expandStyleCalls(source, helpers, filename, moduleName, allowed) {
  if (!source.includes(moduleName)) return source;
  const program = parseCssModule(source, filename);
  const { imports } = moduleBindings(program);
  const declaration = program.body.find((node) =>
    node.type === 'ImportDeclaration' && node.source.value.endsWith('/' + moduleName));
  if (!declaration) return source;
  const names = new Set(declaration.specifiers
    .filter(({ local, imported }) => imported?.name === local.name && allowed.test(local.name))
    .map(({ local }) => local.name));
  const expandable = (node) => {
    if (node?.type !== 'CallExpression' || node.callee.type !== 'Identifier' || !names.has(node.callee.name)) return undefined;
    const values = node.arguments.map(literalValue);
    return values.includes(NOT_LITERAL) ? undefined : encodeTemplateChunk(helpers[node.callee.name](...values).cssText);
  };

  const edits = [];
  const expanded = new Set();
  for (const template of collectStyleTemplates(program)) {
    for (const [index, expression] of template.expressions.entries()) {
      const text = expandable(expression);
      if (text === undefined) continue;
      expanded.add(expression);
      edits.push({ start: template.quasis[index].end, end: template.quasis[index + 1].start, text });
    }
  }
  const uses = new Map();
  visitAst(program, (node) => {
    if (node.type === 'Identifier' && (node.start < declaration.start || node.start >= declaration.end)) {
      uses.set(node.name, (uses.get(node.name) ?? 0) + 1);
    }
    if (expanded.has(node) || !imports.get('css')?.lit) return;
    const text = expandable(node);
    if (text === undefined) return;
    expanded.add(node);
    edits.push({ start: node.start, end: node.end, text: `css\`${text}\`` });
  });
  if (expanded.size === 0) return source;

  for (const call of expanded) uses.set(call.callee.name, uses.get(call.callee.name) - 1);
  const kept = declaration.specifiers.filter(({ local }) => uses.get(local.name) > 0);
  if (kept.length < declaration.specifiers.length) {
    edits.push(kept.length === 0
      ? { start: declaration.start, end: declaration.end, text: '' }
      : {
          start: declaration.specifiers[0].start,
          end: declaration.specifiers.at(-1).end,
          text: kept.map(({ start, end }) => source.slice(start, end)).join(','),
        });
  }
  let code = source;
  for (const { start, end, text } of edits.sort((left, right) => right.start - left.start)) {
    code = code.slice(0, start) + text + code.slice(end);
  }
  return code;
}

export function compactCssModule(source, filename = 'module.js') {
  const program = parseCssModule(source, filename);
  const templates = collectStyleTemplates(program);
  const fragments = droppableFragmentInitializers(program);
  if (templates.length === 0 && fragments.length === 0) {
    return { code: source, templates: 0, minifiedTemplates: 0, removedBytes: 0 };
  }

  const edits = [];
  const expectedCooked = [];
  let minifiedTemplates = 0;
  for (const [templateIndex, template] of templates.entries()) {
    const chunks = template.quasis.map((quasi) => {
      if (quasi.value.cooked == null) {
        throw new Error(`${filename}: CSS template ${templateIndex} has an invalid escape`);
      }
      return quasi.value.cooked;
    });
    // A template nested in another template's interpolation is part of that interpolation's
    // source, which must stay byte-identical, so it is left as authored.
    if (isNestedStyleTemplate(template, templates)) {
      expectedCooked.push(chunks);
      continue;
    }
    let compacted = collapseCssWhitespaceChunks(chunks);
    if (template.expressions.length === 0) {
      try {
        const minified = minifyStylesheet(compacted[0], `${filename}#template-${templateIndex}`);
        if (Buffer.byteLength(encodeTemplateChunk(minified)) < Buffer.byteLength(template.quasis[0].value.raw)) {
          compacted = [minified];
          minifiedTemplates += 1;
        }
      } catch {
        // Some shared token fragments are intentionally not complete stylesheets. The lexical
        // whitespace pass remains safe for them and the package budget still catches regressions.
      }
    }
    expectedCooked.push(compacted);
    for (const [chunkIndex, quasi] of template.quasis.entries()) {
      const encoded = encodeTemplateChunk(compacted[chunkIndex]);
      if (encoded === source.slice(quasi.start, quasi.end)) continue;
      edits.push({ start: quasi.start, end: quasi.end, text: encoded });
    }
  }

  for (const init of fragments) {
    edits.push({ start: init.start, end: init.start, text: '/* @__PURE__ */(()=>' });
    edits.push({ start: init.end, end: init.end, text: ')()' });
  }
  edits.sort((left, right) => left.start - right.start || left.end - right.end);
  let code = '';
  let cursor = 0;
  for (const edit of edits) {
    code += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  code += source.slice(cursor);
  assertStyleTemplateRewrite(source, code, templates, filename, { expectedCooked });
  return {
    code,
    templates: templates.length,
    minifiedTemplates,
    removedBytes: Buffer.byteLength(source) - Buffer.byteLength(code),
  };
}

async function filesWithExtension(directory, extension) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesWithExtension(fullPath, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [fullPath] : [];
  }));
  return nested.flat();
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

const COMPACT_CONCURRENCY = 16;

/** Compacts emitted Lit styles and standalone CSS assets under `directory`. */
export async function compactBuildCss(directory) {
  const [modules, stylesheets] = await Promise.all([
    filesWithExtension(directory, '.js'),
    filesWithExtension(directory, '.css'),
  ]);
  let modulesChanged = 0;
  let stylesheetsChanged = 0;
  let templates = 0;
  let minifiedTemplates = 0;
  let removedBytes = 0;

  // Read before any module is rewritten: the helpers come from the same build they are expanded into.
  const helperFile = path.join(directory, FORCED_COLORS_MODULE);
  const forcedColors = existsSync(helperFile) ? await import(pathToFileURL(helperFile).href) : undefined;

  const scrollbarFile = path.join(directory, 'internal/themed-scrollbar.styles.js');
  const scrollbars = existsSync(scrollbarFile) ? await import(pathToFileURL(scrollbarFile).href) : undefined;

  await mapLimit(modules, COMPACT_CONCURRENCY, async (file) => {
    const source = await readFile(file, 'utf8');
    if (!/css/iu.test(source) && !source.includes('Object.freeze')) return;
    const relative = path.relative(directory, file);
    let expanded = forcedColors ? expandForcedColors(source, forcedColors, relative) : source;
    if (scrollbars && expanded.includes('themedScrollbar')) {
      expanded = expandStyleCalls(expanded, scrollbars, relative, 'themed-scrollbar.styles.js', /^themedScrollbar$/u);
    }
    const result = compactCssModule(expanded, relative);
    templates += result.templates;
    minifiedTemplates += result.minifiedTemplates;
    if (result.code === source) return;
    modulesChanged += 1;
    removedBytes += Buffer.byteLength(source) - Buffer.byteLength(result.code);
    await writeFile(file, result.code);
  });

  await mapLimit(stylesheets, COMPACT_CONCURRENCY, async (file) => {
    const source = await readFile(file, 'utf8');
    const compacted = minifyStylesheet(source, path.relative(directory, file));
    if (Buffer.byteLength(compacted) >= Buffer.byteLength(source)) return;
    stylesheetsChanged += 1;
    removedBytes += Buffer.byteLength(source) - Buffer.byteLength(compacted);
    await writeFile(file, compacted);
  });

  return {
    modules: modules.length,
    modulesChanged,
    stylesheets: stylesheets.length,
    stylesheetsChanged,
    templates,
    minifiedTemplates,
    removedBytes,
  };
}

if (isMainModule(import.meta.url)) {
  const packageDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const directory = process.argv[2] ? path.resolve(process.argv[2]) : path.join(packageDir, 'dist');
  const result = await compactBuildCss(directory);
  console.log(
    `Compacted ${result.templates.toLocaleString('en')} CSS templates and ` +
      `${result.stylesheets.toLocaleString('en')} stylesheets: ` +
      `${result.removedBytes.toLocaleString('en')} bytes removed.`,
  );
}
