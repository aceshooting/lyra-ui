// Single source of truth for how the built-in locale catalogs reach consumers: lyra-ui compiles
// them (src/translations -> dist/translations) but does not publish them; the companion package
// @aceshooting/lyra-translations is assembled from that build output.
export const TRANSLATIONS_PACKAGE = '@aceshooting/lyra-translations';
const LOCALIZATION_ENTRY = '@aceshooting/lyra-ui/localization.js';

const INTERNAL_RUNTIME = /(["'])\.\.\/\.\.\/internal\/localization-runtime\.js\1/gu;
const LOADER_TARGET = /(["'])\.\.\/translations\//gu;

/** A catalog module imports lyra-ui's public localization entry instead of its private runtime. */
export function retargetCatalogImports(source) {
  return source.replace(INTERNAL_RUNTIME, `$1${LOCALIZATION_ENTRY}$1`);
}

/** lyra-ui's lazy locale loaders import the catalogs from the companion package. */
export function retargetLocaleLoaders(source) {
  return source.replace(LOADER_TARGET, `$1${TRANSLATIONS_PACKAGE}/`);
}

const MODULE_TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\[\s\S])*"|'(?:[^'\\\n]|\\[\s\S])*'|`(?:[^`\\]|\\[\s\S])*`|[$\w]+|\S/gu;

/**
 * Specifiers of a module's imports and re-exports. Strings and comments are read as whole tokens, so
 * translated text that mentions `import "../x"` is never taken for one. An escaped specifier is
 * refused: no build emits one, and it would hide its path from the caller.
 */
function moduleSpecifiers(source) {
  const specifiers = [];
  let previous = '';
  let beforePrevious = '';
  for (const [token] of source.matchAll(MODULE_TOKEN)) {
    if (token.startsWith('//') || token.startsWith('/*')) continue;
    if (/^["'`]/u.test(token) && token.length > 1
      && (previous === 'from' || previous === 'import' || (previous === '(' && beforePrevious === 'import'))) {
      if (token.includes('\\')) throw new Error(`escaped module specifier ${token} in a catalog module`);
      specifiers.push(token.slice(1, -1));
    }
    beforePrevious = previous;
    previous = token;
  }
  return specifiers;
}

/**
 * Relative specifiers left in a companion module that would resolve outside the published package.
 * With `file` (the module's path inside the catalog tree, e.g. `de-CH/forms.js`), a specifier that
 * still resolves inside the tree, such as `../de/forms.js`, is fine; without it every `../` counts.
 */
export function relativeSpecifiersOutsideCatalog(source, file) {
  const specifiers = moduleSpecifiers(source).filter((specifier) => /^\.{1,2}\//u.test(specifier));
  if (file === undefined) return specifiers.filter((specifier) => specifier.startsWith('../'));
  const depth = file.split('/').length - 1;
  return specifiers.filter((specifier) => {
    let level = depth;
    for (const segment of specifier.split('/')) {
      if (segment === '..') level -= 1;
      else if (segment !== '.' && segment !== '') level += 1;
      if (level < 0) return true;
    }
    return false;
  });
}

// A minifier may print any message as a template literal; a catalog message never interpolates.
const QUOTES = ['"', "'", '`'];

/** End index (exclusive) of the quoted string literal opening at `start`. */
function stringLiteralEnd(source, start) {
  const quote = source[start];
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === '\\') index += 1;
    else if (quote === '`' && source.startsWith('${', index)) throw new Error('interpolated message in a catalog module');
    else if (source[index] === quote) return index + 1;
  }
  throw new Error('unterminated string literal in a catalog module');
}

/** End index (exclusive) of the message value (a string literal or a flat record) at `start`. */
function messageEnd(source, start) {
  if (QUOTES.includes(source[start])) return stringLiteralEnd(source, start);
  if (source[start] !== '{') throw new Error('unsupported message expression in a catalog module');
  for (let index = start + 1; index < source.length;) {
    const char = source[index];
    if (char === '}') return index + 1;
    index = QUOTES.includes(char) ? stringLiteralEnd(source, index) : index + 1;
  }
  throw new Error('unterminated plural record in a catalog module');
}

/** The catalog literal's messages in order: key and the source range of each `key:value` property. */
function catalogProperties(source, start) {
  const properties = [];
  let index = start;
  while (source[index] !== '}') {
    const keyMatch = /^(?:[$A-Z_a-z][$\w]*|"[^"\\]*"|'[^'\\]*')/u.exec(source.slice(index, index + 300));
    if (!keyMatch || source[index + keyMatch[0].length] !== ':')
      throw new Error('unsupported property in a catalog module');
    const end = messageEnd(source, index + keyMatch[0].length + 1);
    if (source[end] !== ',' && source[end] !== '}') throw new Error('unsupported message expression in a catalog module');
    properties.push({ key: keyMatch[0].replace(/^["']|["']$/gu, ''), start: index, end });
    index = source[end] === ',' ? end + 1 : end;
  }
  return { properties, end: index };
}

const CATALOG_HEADER = /const strings=\{/u;

/**
 * Message keys of a compiled catalog module's `strings` literal, read without running the module;
 * undefined when the module has no such literal. Throws on any other expression inside it.
 */
export function catalogMessageKeys(source) {
  const header = CATALOG_HEADER.exec(source);
  return header ? catalogProperties(source, header.index + header[0].length).properties.map(({ key }) => key) : undefined;
}

/**
 * Drops the named messages from a compiled catalog module's `strings` literal, leaving every other
 * byte of the module unchanged. Returns the rewritten source and the keys it removed; a module
 * without a catalog literal is returned untouched.
 */
export function omitCatalogMessages(source, keys) {
  const header = CATALOG_HEADER.exec(source);
  if (!header || keys.size === 0) return { source, removed: [], catalog: Boolean(header) };
  const kept = [];
  const removed = [];
  const { properties, end: literalEnd } = catalogProperties(source, header.index + header[0].length);
  for (const { key, start, end } of properties) {
    if (keys.has(key)) removed.push(key);
    else kept.push(source.slice(start, end));
  }
  const body = `const strings={${kept.join(',')}`;
  return { source: source.slice(0, header.index) + body + source.slice(literalEnd), removed, catalog: true };
}

/**
 * Parses the generated `src/internal/locale-english-defaults.generated.ts` (written by
 * `locale-english-defaults.mjs`) into lowercase locale tag -> omitted key set.
 */
export function parseEnglishDefaultsModule(source) {
  const names = /^const OMITTED_KEYS = '([$\w ]*)';$/mu.exec(source)?.[1].split(' ').filter(Boolean);
  if (!names) throw new Error('the generated English-default list has no OMITTED_KEYS');
  const result = new Map();
  for (const match of source.matchAll(/^ {2}'([a-z0-9-]+)': '([\d -]*)',$/gmu)) {
    const keys = match[2].split(' ').filter(Boolean).flatMap((range) => {
      const [first, last = first] = range.split('-').map(Number);
      if (!(first <= last && last < names.length)) throw new Error(`${match[1]}: invalid English-default range ${range}`);
      return names.slice(first, last + 1);
    });
    result.set(match[1], new Set(keys));
  }
  return result;
}
