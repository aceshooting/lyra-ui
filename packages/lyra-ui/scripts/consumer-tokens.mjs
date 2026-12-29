import { globSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve } from 'node:path';

const usage = `Usage: lyra-ui check-tokens [path or glob ...]
Check CSS, SCSS, JavaScript, TypeScript, HTML, Vue, Svelte and Astro files for unknown Lyra custom property names.
Directories are scanned recursively. Quote globs to expand them inside the CLI.
Existing paths with no source files are noted when other paths can be checked.
With no arguments, scan the current directory. Exit 1 for findings, 2 for input errors.`;

export const CONSUMER_SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']);
const extensions = new Set([...CONSUMER_SCRIPT_EXTENSIONS, '.css', '.scss', '.html', '.vue', '.svelte', '.astro']);
const ignored = new Set(['node_modules', 'dist', 'build', 'coverage']);
const ignoredDirectory = name => name.startsWith('.') || ignored.has(name);
// Companion packages that declare their own --lr-* custom properties in a custom-elements manifest.
const companions = ['@aceshooting/lyra-gen', '@aceshooting/lyra-live', '@aceshooting/lyra-docs', '@aceshooting/lyra-map', '@aceshooting/lyra-3d', '@aceshooting/lyra-flags'];
// Documented CSS custom properties published at runtime by components or shared coordinators
// rather than declared as component @cssprop inputs in custom-elements.slim.json.
const publishedRuntimeProperties = [
  '--lr-app-rail-inline-footprint',
  '--lr-overlay-stack-index',
];

function manifestProperties(manifest, tokens) {
  for (const module of manifest.modules ?? []) {
    for (const declaration of module.declarations ?? []) {
      for (const property of declaration.cssProperties ?? []) if (typeof property.name === 'string') tokens.add(property.name);
    }
  }
}

/** The tokens of each companion installed beside the application or beside this package. */
function companionTokens(tokens) {
  const resolvers = [createRequire(join(process.cwd(), 'package.json')), createRequire(import.meta.url)];
  for (const name of companions) {
    for (const require of resolvers) {
      let packageFile;
      try { packageFile = require.resolve(`${name}/package.json`); } catch { continue; }
      const metadata = JSON.parse(readFileSync(packageFile, 'utf8'));
      if (typeof metadata.customElements === 'string') {
        try { manifestProperties(JSON.parse(readFileSync(join(dirname(packageFile), metadata.customElements), 'utf8')), tokens); } catch { /* A companion without a readable manifest declares no tokens. */ }
      }
      break;
    }
  }
}

function inventory() {
  const require = createRequire(import.meta.url);
  const read = name => JSON.parse(readFileSync(require.resolve('@aceshooting/lyra-ui/' + name), 'utf8'));
  const tokens = new Set();
  const visit = group => {
    const meta = group.$extensions?.['com.aceshooting.lyra'];
    if (meta?.cssCustomProperty) tokens.add(meta.cssCustomProperty);
    if (meta?.compatibility?.name) tokens.add(meta.compatibility.name);
    // The documented --lr-theme-* input that feeds a resolved token.
    if (meta?.themeInput) tokens.add(meta.themeInput);
    // Every public input a documented token reads, e.g. the subtree lever --lr-icon-button-size-scope.
    if (typeof group.$value === 'string') for (const match of group.$value.matchAll(/var\(\s*(--lr-[\w-]+)/g)) tokens.add(match[1]);
    // A group can also be a token, e.g. color.text alongside color.text.quiet.
    if (group.$root) visit(group.$root);
    for (const [key, value] of Object.entries(group)) {
      if (!key.startsWith('$') && value && typeof value === 'object') visit(value);
    }
  };
  const design = read('design-tokens.json');
  visit(design);
  // Looks and option presets write theme inputs that no single resolved token names.
  for (const look of Object.values(design.$extensions?.['com.aceshooting.lyra.looks']?.definitions ?? {})) {
    for (const name of Object.keys(look.tokens ?? {})) tokens.add(name);
  }
  for (const group of Object.values(design.$extensions?.['com.aceshooting.lyra.options']?.presets ?? {})) {
    for (const preset of Object.values(group)) for (const name of Object.keys(preset)) tokens.add(name);
  }
  // Style-axis inputs and treatment hooks that no single token or element owns.
  for (const name of design.$extensions?.['com.aceshooting.lyra.publicProperties'] ?? []) tokens.add(name);
  for (const name of publishedRuntimeProperties) tokens.add(name);
  manifestProperties(read('custom-elements.slim.json'), tokens);
  companionTokens(tokens);
  return [...tokens].sort();
}

function staticGlobPrefixSegments(target) {
  const segments = target.split(/[\\/]/).filter((part) => part !== '' && part !== '.');
  let count = 0;
  while (count < segments.length && !/[*?[\]{}()]/.test(segments[count])) count += 1;
  return segments.slice(0, count);
}

export function collectConsumerSourceFiles(targets, allowedExtensions = extensions, cwd = process.cwd(), onNote) {
  const files = new Set();
  const emptyTargets = [];
  // Only an explicitly named target can be a symlink here; the recursion skips linked entries.
  const visit = (target, found, info) => {
    if (info.isFile() && allowedExtensions.has(extname(target).toLowerCase())) found.add(resolve(target));
    if (!info.isDirectory()) return;
    for (const entry of readdirSync(target, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || (entry.isDirectory() && ignoredDirectory(entry.name))) continue;
      visit(join(target, entry.name), found, entry);
    }
  };
  for (const target of targets) {
    const found = new Set();
    const resolvedTarget = resolve(cwd, target);
    const info = statSync(resolvedTarget, { throwIfNoEntry: false });
    if (info) {
      visit(resolvedTarget, found, info);
      if (!found.size) emptyTargets.push(target);
    } else {
      const prefix = staticGlobPrefixSegments(target);
      const matches = globSync(target, {
        cwd,
        exclude: (candidate) => {
          const parts = String(candidate).split(/[\\/]/).filter((part) => part !== '' && part !== '.');
          let skip = 0;
          while (skip < prefix.length && skip < parts.length && parts[skip] === prefix[skip]) skip += 1;
          return parts.slice(skip).some((part) => part !== '..' && ignoredDirectory(part));
        },
      });
      // A matched directory does not widen a glob to files outside the pattern.
      for (const match of matches) {
        const fullMatch = resolve(cwd, match);
        if (allowedExtensions.has(extname(fullMatch).toLowerCase()) && lstatSync(fullMatch).isFile()) found.add(fullMatch);
      }
      if (!found.size) throw new Error(`No source files matched ${target}`);
    }
    for (const file of found) files.add(file);
  }
  if (!files.size) throw new Error(`No source files matched ${emptyTargets.join(', ')}`);
  for (const target of emptyTargets) onNote?.(`note: No source files matched ${target}`);
  return [...files].sort();
}

function distance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Array(right.length + 1);
  for (let i = 0; i < left.length; i++) {
    current[0] = i + 1;
    for (let j = 0; j < right.length; j++) {
      current[j + 1] = Math.min(previous[j + 1] + 1, current[j] + 1, previous[j] + Number(left[i] !== right[j]));
    }
    [current, previous] = [previous, current];
  }
  return previous[right.length];
}

/** The candidate with the fewest edits, if it is near enough to be a typing slip: at most the `share` of the name. */
export function nearest(name, names, share) {
  let best;
  let score = Infinity;
  for (const candidate of names) {
    if (Math.abs(name.length - candidate.length) >= score) continue;
    const edits = distance(name, candidate);
    if (edits < score) {
      best = candidate;
      score = edits;
    }
  }
  return score > Math.max(3, Math.ceil(name.length * share)) ? undefined : best;
}

/** Blanks each complete CSS or HTML comment in `text`; an unclosed one stays. Linear: a missing end is looked up once per kind. */
function blankClosedComments(text, blank) {
  let out = '';
  let from = 0;
  let cssOpen = text.indexOf('/*');
  let htmlOpen = text.indexOf('<!--');
  while (cssOpen >= 0 || htmlOpen >= 0) {
    const css = cssOpen >= 0 && (htmlOpen < 0 || cssOpen < htmlOpen);
    const start = css ? cssOpen : htmlOpen;
    const finish = css ? text.indexOf('*/', start + 2) + 2 : htmlCommentClose(text, start);
    if (finish < 2) {
      if (css) cssOpen = -1; else htmlOpen = -1;
      continue;
    }
    out += text.slice(from, start) + blank(text.slice(start, finish));
    from = finish;
    if (cssOpen >= 0 && cssOpen < from) cssOpen = text.indexOf('/*', from);
    if (htmlOpen >= 0 && htmlOpen < from) htmlOpen = text.indexOf('<!--', from);
  }
  return out + text.slice(from);
}

/** Where the HTML comment at `start` ends (after `-->` or `--!>`, or the short forms `<!-->` and `<!--->`), or -1. */
function htmlCommentClose(text, start) {
  const close = /--!?>/g;
  if (text.startsWith('>', start + 4)) return start + 5;
  if (text.startsWith('->', start + 4)) return start + 6;
  close.lastIndex = start + 4;
  return close.exec(text) ? close.lastIndex : -1;
}

function sourceTokens(text, file) {
  // Retain original UTF-16 offsets and newlines for editor diagnostics.
  const blank = comment => comment.replace(/[^\r\n]/g, ' ');
  // A comment opener inside a one-line string (`content: "/*"`) does not start a comment, but a
  // complete comment inside one (a style attribute) is still blanked. A quote after a word character
  // is an apostrophe. In JS/TS/SCSS/SFC files, recognize `//` line comments in the same pass as strings
  // and block/HTML comments so a `//` comment containing `/*` or `<!--` stops at EOL while strings
  // and URL schemes (`https://`) remain intact.
  const commentPattern = /\.(?:[cm]?[jt]sx?|scss|vue|svelte|astro)$/i.test(file)
    ? /(?<!\w)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|(?<!\w:)\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|<!--(?:-?>|[\s\S]*?(?:--!?>|$))/g
    : /(?<!\w)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*')|\/\*[\s\S]*?(?:\*\/|$)|<!--(?:-?>|[\s\S]*?(?:--!?>|$))/g;
  const content = text.replace(
    commentPattern,
    part => (part[0] === '"' || part[0] === "'") ? blankClosedComments(part, blank) : blank(part),
  );
  const pattern = /(?<![\w-])var\(\s*(--lr-[\w-]+)(?=\s*[,)])|(?<![\w-])(--lr-[\w-]+)(?=\s*:)|(['"])(--lr-[\w-]+)\3(?=\s*:)|\b(?:setProperty|getPropertyValue|removeProperty)\(\s*(['"])(--lr-[\w-]+)\5/g;
  const tokens = [];
  let line = 1;
  let lineStart = 0;
  let newline = content.indexOf('\n');
  for (const match of content.matchAll(pattern)) {
    const name = match[1] ?? match[2] ?? match[4] ?? match[6];
    const offset = match.index + match[0].indexOf(name);
    while (newline >= 0 && newline < offset) {
      line++;
      lineStart = newline + 1;
      newline = content.indexOf('\n', lineStart);
    }
    tokens.push({ name, line, column: offset - lineStart + 1 });
  }
  return tokens;
}

export function runCheckTokens(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return 0;
  }
  try {
    const option = args.find(arg => arg.startsWith('-'));
    if (option) throw new Error(`Unknown option ${option}`);
    const files = collectConsumerSourceFiles(args.length ? args : ['.'], extensions, process.cwd(), console.error);
    const names = inventory();
    const known = new Set(names);
    const suggestions = new Map();
    let findings = 0;
    for (const file of files) {
      for (const { name, line, column } of sourceTokens(readFileSync(file, 'utf8'), file)) {
        if (known.has(name)) continue;
        if (!suggestions.has(name)) suggestions.set(name, nearest(name, names, 0.3));
        const suggestion = suggestions.get(name);
        console.error(`${relative(process.cwd(), file)}:${line}:${column}: Unknown token ${name}.${suggestion ? ` Did you mean ${suggestion}?` : ''}`);
        findings++;
      }
    }
    console.log(`Checked ${files.length} file(s), found ${findings} unknown token reference(s).`);
    return findings ? 1 : 0;
  } catch (error) {
    console.error(`check-tokens: ${error.message}`);
    return 2;
  }
}
