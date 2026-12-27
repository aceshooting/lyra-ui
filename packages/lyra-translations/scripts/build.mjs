// Assembles the published tree from lyra-ui's build output: every real locale catalog
// (dist/translations, minus the pseudo-locales that stay in lyra-ui) with its private runtime
// import retargeted to the public `@aceshooting/lyra-ui/localization.js` entry.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  catalogMessageKeys,
  omitCatalogMessages,
  parseEnglishDefaultsModule,
  relativeSpecifiersOutsideCatalog,
  retargetCatalogImports,
} from '../../lyra-ui/scripts/translations-companion.mjs';
import { isMainModule } from '../../lyra-ui/scripts/is-main-module.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const defaultSource = join(packageDir, '..', 'lyra-ui', 'dist', 'translations');
const defaultTarget = join(packageDir, 'dist');
const defaultEnglishDefaults = join(packageDir, '..', 'lyra-ui', 'src', 'internal', 'locale-english-defaults.generated.ts');

function catalogFiles(directory, prefix = '') {
  const files = [];
  const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (prefix === '' && entry.name === 'pseudo') continue;
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory()) files.push(...catalogFiles(join(directory, entry.name), `${relative}/`));
    else if (entry.name.endsWith('.js')) files.push(relative);
  }
  return files;
}

// Only rewrite the compiler's flat catalog shape: string literals (double-quoted, single-quoted,
// or uninterpolated template literals) and plural records whose categories are string literals.
// Any other expression retains its original module representation.
const STRING_LITERAL = String.raw`"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|` + '`' + String.raw`(?:[^` + '`' + String.raw`\\$]|\\[\s\S]|\$(?!\{))*` + '`';
const PLURAL_ENTRY = String.raw`(?:zero|one|two|few|many|other):(?:${STRING_LITERAL})`;
const CATALOG_VALUE = String.raw`${STRING_LITERAL}|\{${PLURAL_ENTRY}(?:,${PLURAL_ENTRY})*\}`;
const DELIMITERS = ['|', '~', '\u001f'];
const SIMPLE_ESCAPES = Object.freeze({
  __proto__: null,
  b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v',
  '\\': '\\', "'": "'", '"': '"', '`': '`', '$': '$',
});

/** Static ECMAScript string/uninterpolated-template literal parser returning undefined on invalid escapes. */
export function parseStringLiteral(literal) {
  const quote = literal[0];
  let out = '';
  for (let i = 1, end = literal.length - 1; i < end; i++) {
    const ch = literal[i];
    if (quote === '`' && ch === '\r') {
      if (literal[i + 1] === '\n') i++;
      out += '\n';
      continue;
    }
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = literal[++i];
    if (next === '\n' || next === '\u2028' || next === '\u2029') continue;
    if (next === '\r') {
      if (literal[i + 1] === '\n') i++;
      continue;
    }
    if (next in SIMPLE_ESCAPES) {
      out += SIMPLE_ESCAPES[next];
    } else if (next === '0') {
      if (literal[i + 1] >= '0' && literal[i + 1] <= '9') return undefined;
      out += '\0';
    } else if (next === 'x') {
      const hex = literal.slice(i + 1, i + 3);
      if (!/^[0-9a-fA-F]{2}$/u.test(hex)) return undefined;
      out += String.fromCharCode(Number.parseInt(hex, 16));
      i += 2;
    } else if (next === 'u') {
      if (literal[i + 1] === '{') {
        const close = literal.indexOf('}', i + 2);
        const hex = close > i + 2 ? literal.slice(i + 2, close) : '';
        if (!/^[0-9a-fA-F]+$/u.test(hex)) return undefined;
        const code = Number.parseInt(hex, 16);
        if (code > 0x10ffff) return undefined;
        out += String.fromCodePoint(code);
        i = close;
      } else {
        const hex = literal.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/u.test(hex)) return undefined;
        out += String.fromCharCode(Number.parseInt(hex, 16));
        i += 4;
      }
    } else if (next >= '1' && next <= '9') {
      return undefined;
    } else {
      out += next;
    }
  }
  return out;
}

// Preserve key order so plural positions and registration order stay unchanged. A colon cannot
// occur in the identifier grammar below. It sets the prefix for following suffixes (including
// an empty suffix when a key is itself the prefix); a lone colon resets it.
function groupedKeys(keys) {
  // A short common prefix across a whole run can obscure much longer ones inside it.
  // Choose consecutive groups from the end, charging each group for its own prefix token.
  const plans = [];
  for (let i = keys.length - 1; i >= 0; i--) {
    const next = plans[i + 1];
    let best = { end: i + 1, prefix: '', saved: (next?.saved ?? 0) - (next?.prefix ? 2 : 0) };
    let prefix = keys[i];
    for (let end = i + 1; end < keys.length; end++) {
      while (!keys[end].startsWith(prefix)) prefix = prefix.slice(0, -1);
      if (!prefix) break;
      const saved = (end - i) * prefix.length - 2 + (plans[end + 1]?.saved ?? 0);
      if (saved > best.saved) best = { end: end + 1, prefix, saved };
    }
    plans[i] = best;
  }
  const tokens = [];
  let previous = '';
  for (let i = 0; i < keys.length;) {
    const { end, prefix } = plans[i];
    if (prefix !== previous) {
      tokens.push(':' + prefix);
      previous = prefix;
    }
    for (let j = i; j < end; j++) tokens.push(keys[j].slice(prefix.length));
    i = end;
  }
  return tokens.join(' ');
}

const GROUPED_START = '((k,v,o={},i=0,s="")=>{for(let j=0;j<k.length;j++){let a=k[j];' +
  'if(a[0]===":")s=a.slice(1);else{o[s+a]=v[i++]}}return o})(';
const GROUPED_HEADER = 'const strings=' + GROUPED_START;

function compactCatalog(source) {
  const header = /^(?:import"[^"]+";)?import\{(registerLyraLocale(?:Delta)?)\}from"@aceshooting\/lyra-ui\/localization\.js";const strings=\{/u.exec(source);
  if (!header) return source;
  const property = new RegExp(String.raw`([a-zA-Z]\w*):(${CATALOG_VALUE})([,}])`, 'gyu');
  property.lastIndex = header[0].length;
  const keys = [];
  const literals = [];
  let end;
  for (let match; (match = property.exec(source));) {
    keys.push(match[1]);
    literals.push(match[2]);
    if (match[3] === '}') {
      end = property.lastIndex;
      break;
    }
  }
  if (!end || !source.startsWith(';' + header[1] + '(', end)) return source;

  let prefix = keys[0];
  for (const key of keys) {
    while (!key.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  const suffixes = JSON.stringify(keys.map(key => key.slice(prefix.length)).join(' '));
  let values = '[' + literals.join(',') + ']';
  let pluralMap = '';
  // Plural records keep their literal text and replace an empty placeholder by position.
  const plurals = [];
  const strings = [];
  let allStrings = true;
  for (let index = 0; index < literals.length; index++) {
    const literal = literals[index];
    if (literal.startsWith('{')) {
      plurals.push(index + ':' + literal);
      strings.push('');
    } else {
      const parsed = parseStringLiteral(literal);
      if (parsed === undefined) {
        allStrings = false;
        break;
      }
      strings.push(parsed);
    }
  }
  if (allStrings) {
    const delimiter = DELIMITERS.find(candidate => strings.every(text => !text.includes(candidate)));
    if (delimiter !== undefined) {
      values = JSON.stringify(strings.join(delimiter)) + '.split(' + JSON.stringify(delimiter) + ')';
      if (plurals.length) pluralMap = ',{' + plurals.join(',') + '}';
    }
  }
  const keyExpr = (prefix ? JSON.stringify(prefix) + '+' : '') + 'k[i]';
  let expression = pluralMap
    ? '((k,v,p,o={})=>{for(let i=0;i<k.length;i++)o[' + keyExpr + ']=p[i]??v[i];return o})(' + suffixes + '.split(" "),' + values + pluralMap + ')'
    : '((k,v,o={})=>{for(let i=0;i<k.length;i++)o[' + keyExpr + ']=v[i];return o})(' + suffixes + '.split(" "),' + values + ')';
  // Charge the grouped form for its larger decoder even on short slices.
  if (!prefix && suffixes.length > 64) {
    const grouped = JSON.stringify(groupedKeys(keys));
    if (suffixes.length - grouped.length >= 64) {
      const data = pluralMap ? 'Object.assign(' + values + pluralMap + ')' : values;
      expression = GROUPED_START + grouped + '.split(" "),' + data + ')';
    }
  }
  const start = header[0].length - 1;
  return Buffer.byteLength(expression) < Buffer.byteLength(source.slice(start, end))
    ? source.slice(0, start) + expression + source.slice(end) : source;
}

const JSON_STRING = String.raw`"(?:[^"\\]|\\.)*"`;
const COMPACT_CATALOG = new RegExp(
  String.raw`const strings=\(\(k,v(?:,p)?,o=\{\}\)=>\{for\(let i=0;i<k\.length;i\+\+\)o\[(?:(${JSON_STRING})\+)?k\[i\]\]=` +
    String.raw`(?:p\[i\]\?\?)?v\[i\];return o\}\)\((${JSON_STRING})\.split\(" "\),`, 'u');

/**
 * Message keys of an assembled catalog module, in either the compiler's literal form or the form
 * `compactCatalog` writes, read as data: the module is never run. Empty for a module that only
 * imports other slices; throws when a `strings` value has any other shape.
 */
export function assembledCatalogKeys(source) {
  const start = source.indexOf(GROUPED_HEADER);
  if (start >= 0) {
    const encoded = /^"([\w: ]+)"\.split\(" "\),/u.exec(source.slice(start + GROUPED_HEADER.length));
    if (!encoded) throw new Error('unsupported catalog module');
    const keys = [];
    let prefix = '';
    for (const token of encoded[1].split(' ')) {
      if (token.startsWith(':')) prefix = token.slice(1);
      else keys.push(prefix + token);
    }
    return keys;
  }
  const compact = COMPACT_CATALOG.exec(source);
  if (compact) {
    const prefix = compact[1] ? JSON.parse(compact[1]) : '';
    return JSON.parse(compact[2]).split(' ').map((suffix) => prefix + suffix);
  }
  const keys = catalogMessageKeys(source);
  if (keys === undefined && /\bregisterLyraLocale(?:Delta)?\s*\(/u.test(source)) throw new Error('unsupported catalog module');
  return keys ?? [];
}

/** Puts a finished directory in place of `target`; the previous one returns if the swap fails. */
export function replaceDirectory(staging, target, move = renameSync) {
  const previous = `${staging}.previous`;
  const replaces = existsSync(target);
  if (replaces) move(target, previous);
  try {
    move(staging, target);
  } catch (error) {
    if (replaces) move(previous, target);
    throw error;
  }
  rmSync(previous, { recursive: true, force: true });
}

// A message equal to the English default is omitted where the runtime falls straight back to that
// default (lyra-ui's scripts/locale-english-defaults.mjs decides which); every listed message must
// be found in its locale's catalogs, so the list and the published catalogs cannot drift apart.
export function buildTranslations({ source = defaultSource, target = defaultTarget, englishDefaults = defaultEnglishDefaults } = {}) {
  if (!existsSync(source)) {
    throw new Error('packages/lyra-ui/dist/translations is missing; run `pnpm --filter @aceshooting/lyra-ui build` first.');
  }
  const omitted = parseEnglishDefaultsModule(readFileSync(englishDefaults, 'utf8'));
  const files = catalogFiles(source);
  if (files.length === 0) throw new Error('lyra-ui emitted no locale catalogs.');
  mkdirSync(dirname(target), { recursive: true });
  // Everything is assembled and checked beside the target, so a refused build keeps the previous one.
  const staging = mkdtempSync(join(dirname(target), `.${basename(target)}-`));
  try {
    assembleCatalogs({ source, files, omitted, staging });
    // `mkdtemp` creates a private directory; the output is an ordinary one.
    chmodSync(staging, 0o755);
    replaceDirectory(staging, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return files.length;
}

function assembleCatalogs({ source, files, omitted, staging }) {
  const removedByLocale = new Map();
  for (const file of files) {
    const locale = (file.includes('/') ? file.slice(0, file.indexOf('/')) : file.slice(0, -'.js'.length)).toLowerCase();
    const trimmed = omitCatalogMessages(retargetCatalogImports(readFileSync(join(source, file), 'utf8')),
      omitted.get(locale) ?? new Set());
    const output = trimmed.source;
    const stray = relativeSpecifiersOutsideCatalog(output, file);
    if (stray.length > 0) throw new Error(`${file} imports outside the catalog tree: ${stray.join(', ')}`);
    if (trimmed.catalog) {
      const removed = removedByLocale.get(locale) ?? new Set();
      for (const key of trimmed.removed) removed.add(key);
      removedByLocale.set(locale, removed);
    }
    mkdirSync(dirname(join(staging, file)), { recursive: true });
    writeFileSync(join(staging, file), compactCatalog(output));
  }
  // Every locale with listed messages must be assembled and omit exactly that list, counted once per key.
  for (const locale of new Set([...omitted.keys(), ...removedByLocale.keys()])) {
    const removed = removedByLocale.get(locale) ?? new Set();
    const expected = omitted.get(locale) ?? new Set();
    if (removed.size !== expected.size || [...expected].some((key) => !removed.has(key)))
      throw new Error(`${locale}: the published catalogs do not carry exactly the listed English-default messages`);
  }
  writeFileSync(join(staging, 'side-effect-only.d.ts'), 'export {};\n');
  // One declaration per family, shared by every locale: the package exports resolve a slice's types here.
  mkdirSync(join(staging, 'types'));
  for (const family of new Set(files.filter((file) => file.includes('/')).map((file) => basename(file, '.js')))) {
    writeFileSync(join(staging, 'types', `${family}.d.ts`), 'export {};\n');
  }
}

if (isMainModule(import.meta.url)) {
  console.log(`Locale catalogs assembled: ${buildTranslations()} modules.`);
}
