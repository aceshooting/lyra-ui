import { isMainModule } from './is-main-module.mjs';

// Fails when a component re-declares a union the shared styling vocabulary already owns,
// declares an off-vocabulary fork of a shared styling concept, or declares a shared-vocabulary
// property without `reflect: true` and a converter/normalizing setter.
// Run: node scripts/check-style-vocabulary.mjs

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineAtOffset, parseProgram, visitAst } from './lib/ast.mjs';

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const componentsRoot = join(packageDir, 'src', 'components');
const vocabularyPaths = [
  join(packageDir, 'src', 'internal', 'variants.ts'),
  join(packageDir, 'src', 'internal', 'shared-unions.ts'),
];
const themeVocabularyPath = join(packageDir, 'src', 'theme', 'style-options.ts');

/** Every `export type X = 'a' | 'b';` in a source file, as a name -> sorted member list. */
export function readStringUnions(source) {
  const unions = new Map();
  // Deliberately only single-line unions with string-literal members: a multi-line or computed union
  // is not the shape this rule is about, and matching it loosely would produce false positives.
  for (const match of source.matchAll(/export type ([A-Za-z][\w]*)\s*=\s*((?:\s*'[^']*'\s*\|)+\s*'[^']*')\s*;/g)) {
    const members = [...match[2].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    unions.set(match[1], members);
  }
  return unions;
}

export const key = (members) => [...members].sort().join('|');

const REGEX_MAY_FOLLOW = new Set([
  '', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^',
]);

/** Index just past a string or template literal opened at `start`, honouring backslash escapes. */
function endOfLiteral(source, start, quote) {
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === quote) return i + 1;
  }
  return source.length;
}

/**
 * Index just past a regular-expression literal opened at `start`, or `start` itself when the text
 * is not one. Character classes are tracked because an unescaped `/` inside one does not close the
 * literal, and a newline rules the literal out entirely.
 */
function endOfRegex(source, start) {
  let inClass = false;
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\n') return start;
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return i + 1;
  }
  return start;
}

/**
 * The same source with every comment replaced by a single space.
 */
export function stripComments(source) {
  let out = '';
  let previous = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      out += ' ';
      i = end === -1 ? source.length : end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*' + '/', i + 2);
      out += ' ';
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = endOfLiteral(source, i, ch);
      out += source.slice(i, end);
      previous = ch;
      i = end;
      continue;
    }
    if (ch === '/' && REGEX_MAY_FOLLOW.has(previous)) {
      const end = endOfRegex(source, i);
      if (end > i) {
        out += source.slice(i, end);
        previous = '/';
        i = end;
        continue;
      }
    }
    out += ch;
    if (!/\s/.test(ch)) previous = ch;
    i += 1;
  }
  return out;
}

/** Every string-literal union ANYWHERE in a source file, as a list of member lists. */
export function readInlineStringUnions(source) {
  const unions = [];
  for (const match of source.matchAll(/'[^'\n]*'(?:\s*\|\s*'[^'\n]*')+/g)) {
    unions.push({ members: [...match[0].matchAll(/'([^']*)'/g)].map((m) => m[1]) });
  }
  return unions;
}

/** Whether a file already imports the canonical name it would otherwise be re-spelling. */
export function importsSharedUnion(source, name) {
  for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*'([^']*)'/g)) {
    if (!/internal\/(?:variants|shared-unions)(?:\.js)?$/.test(match[2])) continue;
    const imported = match[1]
      .split(',')
      .map((part) => part.replace(/^\s*type\s+/, '').split(/\s+as\s+/)[0].trim());
    if (imported.includes(name)) return true;
  }
  return false;
}

/** Combines canonical union sources while retaining the module a component should import. */
export function buildSharedVocabulary(sources) {
  const owners = new Map();
  for (const { modulePath, source } of sources) {
    for (const [name, members] of readStringUnions(source)) {
      const memberKey = key(members);
      const existing = owners.get(memberKey);
      if (existing) {
        throw new Error(
          `canonical union \`${name}\` in ${modulePath} duplicates \`${existing.name}\` in ${existing.modulePath}`
        );
      }
      owners.set(memberKey, { name, modulePath });
    }
  }
  return owners;
}

/** Build a name -> member Set map for canonical shared vocabulary unions. */
export function buildSharedVocabularyByName(sources) {
  const byName = new Map();
  for (const { source } of sources) {
    for (const [name, members] of readStringUnions(source)) {
      byName.set(name, new Set(members));
    }
  }
  return byName;
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(class|types)\.ts$/.test(entry.name) || entry.name.endsWith('-types.ts') ? [file] : [];
  });
}

export const ALLOWED = new Map([]);
export const ALLOWED_INLINE = new Map([]);
export const INLINE_RULE_MODULES = new Set(['internal/variants.ts']);

/** Both duplicate-union rules for one file, over a comment-free view of it. */
export function fileFindings(where, rawSource, sharedByKey) {
  const source = stripComments(rawSource);
  const findings = [];
  const reported = new Set();
  for (const [name, members] of readStringUnions(source)) {
    const owner = sharedByKey.get(key(members));
    if (!owner) continue;
    reported.add(key(members));
    if (ALLOWED.has(name)) continue;
    findings.push(
      `${where}: \`${name}\` duplicates \`${owner.name}\` -- import it from ${owner.modulePath} instead`
    );
  }
  for (const { members } of readInlineStringUnions(source)) {
    const memberKey = key(members);
    const owner = sharedByKey.get(memberKey);
    if (!owner || reported.has(memberKey)) continue;
    if (!INLINE_RULE_MODULES.has(owner.modulePath)) continue;
    if (importsSharedUnion(source, owner.name)) continue;
    if (ALLOWED_INLINE.has(`${where}:${owner.name}`)) continue;
    reported.add(memberKey);
    findings.push(
      `${where}: an inline union re-spells every member of \`${owner.name}\` -- import it from ${owner.modulePath} instead`
    );
  }
  return findings;
}

const SHARED_STYLE_VOCABULARY = new Map([
  ['variant', new Set(['LyraVariant'])],
  ['appearance', new Set(['LyraAppearance'])],
  ['frame', new Set(['LyraFrame'])],
  ['size', new Set(['LyraSize', 'LyraSizeStep'])],
  ['orientation', new Set(['LyraOrientation'])],
]);

const SHARED_VOCAB_SUFFIX_TO_CANONICAL = [
  [/Variant$/, 'LyraVariant'],
  [/Appearance$/, 'LyraAppearance'],
  [/Frame$/, 'LyraFrame'],
  [/Orientation$/, 'LyraOrientation'],
  [/Density$/, 'LyraDensity'],
];

const PROPERTY_EXEMPT_RE = /^\s*\/\/\s*(?:style-vocabulary-exempt|reflected-converter-exempt):\s*(.+?)\s*$/;

function hasPropertyExemption(lines, lineNumber) {
  for (let index = lineNumber - 2; index >= 0 && lineNumber - 2 - index <= 10; index -= 1) {
    const text = lines[index] ?? '';
    if (text.trim() === '') continue;
    if (PROPERTY_EXEMPT_RE.test(text)) return true;
    if (!/^\s*(?:\/\/|\/\*\*?|\*)/.test(text)) break;
  }
  return false;
}

function memberKeyName(node) {
  if (node.key?.type === 'Identifier') return node.key.name;
  if (node.key?.type === 'Literal' && typeof node.key.value === 'string') return node.key.value;
  return null;
}

function propertyDecoratorOptions(member) {
  for (const decorator of member.decorators ?? []) {
    const expr = decorator.expression;
    if (expr?.type !== 'CallExpression' || expr.callee?.type !== 'Identifier' || expr.callee.name !== 'property') {
      continue;
    }
    const arg = expr.arguments?.[0];
    if (!arg || arg.type !== 'ObjectExpression') return new Map();
    const map = new Map();
    for (const prop of arg.properties ?? []) {
      if (prop.type !== 'Property') continue;
      const propKey = prop.key?.type === 'Identifier' ? prop.key.name : prop.key?.value;
      if (typeof propKey === 'string') map.set(propKey, prop.value);
    }
    return map;
  }
  return null;
}

function resolveRelativeTs(fromFile, specifier) {
  if (!fromFile || !specifier?.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  for (const candidate of [base.replace(/\.js$/, '.ts'), `${base}.ts`, join(base, 'index.ts')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function extractCanonicalTypeName(typeNode, aliases, imports, classTypeParams, visiting, absoluteFile) {
  if (!typeNode) return null;
  if (typeNode.type === 'TSParenthesizedType') {
    return extractCanonicalTypeName(typeNode.typeAnnotation, aliases, imports, classTypeParams, visiting, absoluteFile);
  }
  if (typeNode.type === 'TSUnionType') {
    const nonNullish = (typeNode.types ?? []).filter(
      (member) => member.type !== 'TSNullKeyword' && member.type !== 'TSUndefinedKeyword',
    );
    if (nonNullish.length === 1) {
      return extractCanonicalTypeName(nonNullish[0], aliases, imports, classTypeParams, visiting, absoluteFile);
    }
    // Widened union such as `BadgeVariant | 'text'` still anchors to the canonical vocabulary.
    for (const member of nonNullish) {
      const resolved = extractCanonicalTypeName(member, aliases, imports, classTypeParams, visiting, absoluteFile);
      if (resolved) return resolved;
    }
    return null;
  }
  if (typeNode.type !== 'TSTypeReference' || typeNode.typeName?.type !== 'Identifier') return null;
  const name = typeNode.typeName.name;
  for (const canonicalSet of SHARED_STYLE_VOCABULARY.values()) {
    if (canonicalSet.has(name)) return name;
  }
  if (visiting.has(name)) return null;
  const nextVisiting = new Set(visiting).add(name);

  if (classTypeParams.has(name)) {
    return extractCanonicalTypeName(classTypeParams.get(name), aliases, imports, classTypeParams, nextVisiting, absoluteFile);
  }
  if (aliases.has(name)) {
    return extractCanonicalTypeName(aliases.get(name), aliases, imports, classTypeParams, nextVisiting, absoluteFile);
  }
  if (imports.has(name)) {
    const imp = imports.get(name);
    for (const canonicalSet of SHARED_STYLE_VOCABULARY.values()) {
      if (canonicalSet.has(imp.imported)) return imp.imported;
    }
    const target = resolveRelativeTs(absoluteFile, imp.source);
    if (target) {
      const targetSource = readFileSync(target, 'utf8');
      const targetProgram = parseProgram(target, targetSource);
      const targetAliases = new Map();
      const targetImports = new Map();
      collectModuleTypeTables(targetProgram, targetAliases, targetImports);
      const targetNode = targetAliases.get(imp.imported);
      if (targetNode) {
        return extractCanonicalTypeName(targetNode, targetAliases, targetImports, new Map(), nextVisiting, target);
      }
      if (targetImports.has(imp.imported)) {
        const reimp = targetImports.get(imp.imported);
        for (const canonicalSet of SHARED_STYLE_VOCABULARY.values()) {
          if (canonicalSet.has(reimp.imported)) return reimp.imported;
        }
      }
    }
  }
  return null;
}

function collectModuleTypeTables(program, aliases, imports) {
  for (const statement of program.body) {
    if (statement.type === 'ImportDeclaration') {
      const sourceValue = statement.source?.value;
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.type === 'ImportSpecifier') {
          imports.set(specifier.local.name, {
            source: sourceValue,
            imported: specifier.imported?.name ?? specifier.imported?.value,
          });
        }
      }
      continue;
    }
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type === 'TSTypeAliasDeclaration' && declaration.id?.name) {
      aliases.set(declaration.id.name, declaration.typeAnnotation);
    }
    if (statement.type === 'ExportNamedDeclaration' && statement.source?.value) {
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.type === 'ExportSpecifier') {
          imports.set(specifier.exported?.name ?? specifier.local.name, {
            source: statement.source.value,
            imported: specifier.local.name,
          });
        }
      }
    }
  }
}

/**
 * Assert that `@property(...)` declarations for `variant`, `appearance`, `frame`, `size`, and
 * `orientation` typed with a canonical shared vocabulary declare `reflect: true` and a converter
 * (or normalizing setter).
 */
export function sharedVocabularyPropertyFindings(
  where,
  rawSource,
  { absoluteFile, allowlist = new Set() } = {},
) {
  const program = parseProgram(where, rawSource);
  const aliases = new Map();
  const imports = new Map();
  collectModuleTypeTables(program, aliases, imports);

  const lines = rawSource.split('\n');
  const findings = [];
  const matchedAllowlist = new Set();

  visitAst(program, (node) => {
    if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return;
    const className = node.id?.name ?? 'AnonymousClass';
    const classTypeParams = new Map();
    for (const param of node.typeParameters?.params ?? []) {
      const paramName = param.name?.type === 'Identifier' ? param.name.name : param.name;
      if (typeof paramName === 'string' && (param.constraint || param.default)) {
        classTypeParams.set(paramName, param.constraint ?? param.default);
      }
    }
    const body = node.body?.body ?? [];
    const setters = new Set();
    for (const member of body) {
      if (member.type === 'MethodDefinition' && member.kind === 'set') {
        const name = memberKeyName(member);
        if (name) setters.add(name);
      }
    }

    for (const member of body) {
      if (member.type !== 'PropertyDefinition' && member.type !== 'MethodDefinition') continue;
      if (member.static) continue;
      const options = propertyDecoratorOptions(member);
      if (!options) continue;
      const attrOpt = options.get('attribute');
      if (attrOpt?.type === 'Literal' && attrOpt.value === false) continue;

      const propName = memberKeyName(member);
      const expectedVocab = propName ? SHARED_STYLE_VOCABULARY.get(propName) : null;
      if (!expectedVocab) continue;

      let typeNode = null;
      if (member.type === 'PropertyDefinition') {
        typeNode = member.typeAnnotation?.typeAnnotation ?? null;
      } else if (member.type === 'MethodDefinition') {
        if (member.kind === 'get') typeNode = member.value?.returnType?.typeAnnotation ?? null;
        else if (member.kind === 'set') typeNode = member.value?.params?.[0]?.typeAnnotation?.typeAnnotation ?? null;
      }

      const canonical = extractCanonicalTypeName(
        typeNode,
        aliases,
        imports,
        classTypeParams,
        new Set(),
        absoluteFile,
      );
      if (!canonical || !expectedVocab.has(canonical)) continue;

      const line = lineAtOffset(rawSource, member.start ?? 0);
      if (hasPropertyExemption(lines, line)) continue;

      const reflectOpt = options.get('reflect');
      const hasReflect = reflectOpt?.type === 'Literal' && reflectOpt.value === true;
      const hasConverter = options.has('converter') || (member.type === 'MethodDefinition' && setters.has(propName));

      if (!hasReflect) {
        const allowKey = `${where}:${className}.${propName}:reflect`;
        if (allowlist.has(allowKey)) {
          matchedAllowlist.add(allowKey);
        } else {
          findings.push(
            `${where}:${line}: ${className}.${propName} (\`${canonical}\`) omits \`reflect: true\``,
          );
        }
      }
      if (!hasConverter) {
        const allowKey = `${where}:${className}.${propName}:converter`;
        if (allowlist.has(allowKey)) {
          matchedAllowlist.add(allowKey);
        } else {
          findings.push(
            `${where}:${line}: ${className}.${propName} (\`${canonical}\`) omits a shared converter or normalizing setter`,
          );
        }
      }
    }
  });

  return { findings, matchedAllowlist };
}

/**
 * Detect component-local string-literal unions named `*Variant`/`*Appearance`/`*Frame`/
 * `*Orientation`/`*Density` whose members drift outside the canonical shared vocabulary or
 * re-spell a raw literal subset instead of importing/deriving from the canonical union.
 */
export function offVocabularyAliasFindings(
  where,
  rawSource,
  sharedByName,
  { allowlist = new Set() } = {},
) {
  const source = stripComments(rawSource);
  const findings = [];
  const matchedAllowlist = new Set();

  for (const [name, members] of readStringUnions(source)) {
    const suffixRule = SHARED_VOCAB_SUFFIX_TO_CANONICAL.find(([pattern]) => pattern.test(name));
    if (!suffixRule) continue;
    const canonicalName = suffixRule[1];
    const canonicalMembers = sharedByName.get(canonicalName);
    if (!canonicalMembers) continue;
    if (importsSharedUnion(source, canonicalName)) continue;

    const offMembers = members.filter((member) => !canonicalMembers.has(member));
    const isRawSubset = offMembers.length === 0 && members.length < canonicalMembers.size;
    if (offMembers.length === 0 && !isRawSubset) continue;

    const allowKey = `${where}:${name}`;
    if (allowlist.has(allowKey)) {
      matchedAllowlist.add(allowKey);
      continue;
    }
    const sourceModule = canonicalName === 'LyraDensity' ? 'theme/style-options.ts' : 'internal/variants.ts';
    findings.push(
      offMembers.length > 0
        ? `${where}: \`${name}\` defines off-vocabulary ${canonicalName} member(s) (${offMembers.map((m) => `'${m}'`).join(', ')}) -- align with \`${canonicalName}\` from ${sourceModule}`
        : `${where}: \`${name}\` re-spells a raw string-literal subset of \`${canonicalName}\` -- derive via \`Extract<${canonicalName}, ...>\` from ${sourceModule}`,
    );
  }
  return { findings, matchedAllowlist };
}

/**
 * Shrink-only grandfathered backlogs for pre-existing components pending harmonization.
 * Any newly added violation fails immediately, and any fixed entry fails as stale until removed.
 */
export const SHARED_PROPERTY_BACKLOG = new Set([
  'src/components/charts/chart/chart.class.ts:LyraChart.size:reflect',
  'src/components/charts/chart/chart.class.ts:LyraChart.size:converter',
  'src/components/conversation/prompt-input/prompt-input.class.ts:LyraPromptInput.frame:reflect',
  'src/components/conversation/prompt-input/prompt-input.class.ts:LyraPromptInput.frame:converter',
  'src/components/layout/carousel/carousel.class.ts:LyraCarousel.orientation:reflect',
  'src/components/layout/carousel/carousel.class.ts:LyraCarousel.orientation:converter',
  'src/components/overlays/badge/badge.class.ts:LyraBadge.variant:converter',
]);
export const OFF_VOCABULARY_ALIAS_BACKLOG = new Set([
  'src/components/data/data-grid/data-grid-types.ts:DataGridAppearance',
  'src/components/data/sparkline/sparkline.class.ts:LyraSparklineAppearance',
  'src/components/forms/radio/radio.class.ts:RadioAppearance',
  'src/components/layout/menu/menu-item.class.ts:MenuItemVariant',
  'src/components/media/image-editor/image-editor.class.ts:LyraImageEditorDensity',
  'src/components/media/map/map-types.ts:LyraMapAnchorCloseAppearance',
]);

export const FOCUS_RING_OWNERS = new Set([
  'src/internal/interactive-control.styles.ts',
  'src/internal/tokens.styles.ts',
]);

/** Hand-written `outline`/`outline-offset` declarations that read a `--lr-focus-ring*` token. */
export function focusRingFindings(where, rawSource) {
  if (FOCUS_RING_OWNERS.has(where.replaceAll('\\', '/'))) return [];
  const source = stripComments(rawSource);
  const findings = [];
  for (const match of source.matchAll(/(?:^|[\s;{`'"])(outline(?:-offset)?)\s*:([^;{}]*)/g)) {
    if (!match[2].includes('--lr-focus-ring')) continue;
    const line = source.slice(0, match.index).split('\n').length;
    findings.push(
      `${where}:${line}: hand-written \`${match[1]}\` from the focus-ring tokens -- use a focusRing* fragment from internal/interactive-control.styles.ts`
    );
  }
  return findings;
}

export const TOKEN_NAME_EXCEPTIONS = new Map([
  ['--lr-badge-background', 'published override alias of --lr-badge-bg'],
  ['--lr-skeleton-border-radius', 'published Shoelace-paired name'],
  ['--lr-switch-track-hover-fill', 'published track paint token'],
  ['--lr-switch-track-active-fill', 'published track paint token'],
]);

const TOKEN_NAME_RULES = [
  [/-(?:background|border-radius)$/, 'spell the suffix `-bg` / `-radius`'],
  [/-(?:bg|color|border|border-color)-(?:hover|active)$/, 'put the state before the property (`-hover-bg`, `-active-color`)'],
  [/-(?:hover|active|pressed|selected|disabled|current|checked)-fill$/, 'a state-qualified background is `-<state>-bg`'],
];

/** `@cssprop` names that break the component token spelling. */
export function tokenNameFindings(where, rawSource) {
  const findings = [];
  for (const match of rawSource.matchAll(/@cssprop(?:erty)?\s+\[?(--lr-[a-z0-9-]+)/g)) {
    const name = match[1];
    if (TOKEN_NAME_EXCEPTIONS.has(name)) continue;
    const rule = TOKEN_NAME_RULES.find(([pattern]) => pattern.test(name));
    if (!rule) continue;
    const line = rawSource.slice(0, match.index).split('\n').length;
    findings.push(`${where}:${line}: \`${name}\` -- ${rule[1]}`);
  }
  return findings;
}

function ringSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return ringSourceFiles(file);
    return entry.name.endsWith('.ts') && !/\.(test|stories|generated|property\.test)\.ts$/.test(entry.name) ? [file] : [];
  });
}

if (isMainModule(import.meta.url)) {
  const vocabSources = vocabularyPaths.map((file) => ({
    modulePath: relative(join(packageDir, 'src'), file).replaceAll('\\', '/'),
    source: readFileSync(file, 'utf8'),
  }));
  const sharedByKey = buildSharedVocabulary(vocabSources);
  const sharedByName = buildSharedVocabularyByName([
    ...vocabSources,
    ...(existsSync(themeVocabularyPath)
      ? [{ modulePath: 'theme/style-options.ts', source: readFileSync(themeVocabularyPath, 'utf8') }]
      : []),
  ]);
  if (sharedByKey.size === 0) {
    throw new Error('parsed no shared unions from the internal vocabulary modules -- their file shape changed');
  }

  const findings = [];
  const matchedProps = new Set();
  const matchedOffVocab = new Set();

  for (const file of sourceFiles(componentsRoot)) {
    const where = relative(packageDir, file).replaceAll('\\', '/');
    const source = readFileSync(file, 'utf8');
    findings.push(...fileFindings(where, source, sharedByKey));

    const propCheck = sharedVocabularyPropertyFindings(where, source, {
      absoluteFile: file,
      allowlist: SHARED_PROPERTY_BACKLOG,
    });
    findings.push(...propCheck.findings);
    for (const item of propCheck.matchedAllowlist) matchedProps.add(item);

    const aliasCheck = offVocabularyAliasFindings(where, source, sharedByName, {
      allowlist: OFF_VOCABULARY_ALIAS_BACKLOG,
    });
    findings.push(...aliasCheck.findings);
    for (const item of aliasCheck.matchedAllowlist) matchedOffVocab.add(item);
  }

  for (const stale of SHARED_PROPERTY_BACKLOG) {
    if (!matchedProps.has(stale)) {
      findings.push(`stale SHARED_PROPERTY_BACKLOG entry (remove it): ${stale}`);
    }
  }
  for (const stale of OFF_VOCABULARY_ALIAS_BACKLOG) {
    if (!matchedOffVocab.has(stale)) {
      findings.push(`stale OFF_VOCABULARY_ALIAS_BACKLOG entry (remove it): ${stale}`);
    }
  }

  for (const file of ringSourceFiles(join(packageDir, 'src'))) {
    const where = relative(packageDir, file).replaceAll('\\', '/');
    const source = readFileSync(file, 'utf8');
    findings.push(...focusRingFindings(where, source));
    findings.push(...tokenNameFindings(where, source));
  }

  if (findings.length) {
    console.error(`Style-vocabulary contract failed with ${findings.length} finding(s):`);
    for (const finding of findings) console.error(`- ${finding}`);
    console.error(
      '\nShared unions live in src/internal/variants.ts and src/internal/shared-unions.ts. Re-export a local alias when a mirrored manifest contract requires its existing name.'
    );
    process.exitCode = 1;
  } else {
    console.log(`Style-vocabulary contract passed: ${sharedByKey.size} shared unions, no component-local duplicates.`);
  }
}
