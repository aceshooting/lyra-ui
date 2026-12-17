// Check numeric reactive properties for a nearby finite guard or a documented exemption.
// Proximity is a heuristic. The guard may consume a local value a few lines after a property read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProgram, visitAst } from './lib/ast.mjs';
import { classesOf, memberName, optionValue, reactiveProperties, unwrapExpression } from './lib/class-members.mjs';
import { walk } from './lib/fs-walk.mjs';

const packageDir = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const componentsRoot = path.join(packageDir, 'src', 'components');
const internalRoot = path.join(packageDir, 'src', 'internal');

// These normalizers bound the result. A converter or validity check that lets an
// unbounded value reach other consumers does not qualify.
const GUARD_HELPERS = new Map([
  ['numbers', ['finiteNumber', 'finiteRange', 'finiteInteger', 'finiteCount', 'finiteDuration']],
  ['source-paging', ['normalizeSourcePage', 'normalizeSourcePageSize', 'displayedSourcePage', 'sourcePageOfRecord']],
  ['length-constraints', ['normalizeLengthLimit']],
  ['calendar-core', ['normalizeCalendarMonths']],
  ['histogram-bin', ['normalizeHistogramBinCount']],
  ['heatmap-limits', ['normalizeBucketCount']],
]);
const EXEMPT_RE = /^\s*\/\/\s*numeric-guard-exempt:\s*(.+?)\s*$/;

const GUARD_CONTEXT_LINES = 6;

const walkSources = (directory) =>
  walk(directory).filter((file) => {
    const name = path.basename(file);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.stories.ts') && !name.endsWith('.d.ts');
  });

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds a fast index->0-based-line-number lookup for a single source string. */
function makeLineLookup(source) {
  const newlineIndexes = [];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') newlineIndexes.push(i);
  return (index) => {
    // Number of newlines strictly before `index` == 0-based line number.
    let lo = 0;
    let hi = newlineIndexes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (newlineIndexes[mid] < index) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
}

/** Whether a type annotation admits numbers and otherwise only `null`/`undefined`. */
function isNumericType(type) {
  const members = type?.type === 'TSUnionType' ? type.types : [type];
  const isNumber = (member) => member?.type === 'TSNumberKeyword' ||
    (member?.type === 'TSLiteralType' && isNumericLiteral(member.literal));
  return members.some(isNumber) &&
    members.every((member) => isNumber(member) || ['TSNullKeyword', 'TSUndefinedKeyword'].includes(member?.type));
}

function isNumericLiteral(node) {
  const value = unwrapExpression(node);
  const signed = value?.type === 'UnaryExpression' && /^[-+]$/.test(value.operator);
  return typeof (signed ? value.argument : value)?.value === 'number';
}

/** Top-level `const` declarators of `program`, by name. */
function moduleConstants(program) {
  const constants = new Map();
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
    for (const declarator of declaration.declarations) {
      if (declarator.id.type === 'Identifier') constants.set(declarator.id.name, declarator);
    }
  }
  return constants;
}

/** The expression a name stands for, following same-module `const` aliases up to a numeric annotation. */
function resolveConstant(node, constants) {
  const seen = new Set();
  let value = unwrapExpression(node);
  while (value?.type === 'Identifier' && constants.has(value.name) && !seen.has(value.name)) {
    seen.add(value.name);
    const { id, init } = constants.get(value.name);
    if (id.typeAnnotation && isNumericType(id.typeAnnotation.typeAnnotation)) return { type: 'Literal', value: 0 };
    value = unwrapExpression(init);
  }
  return value;
}

/** Whether a class member (a field, an accessor, or one half of a get/set pair) holds a number. */
function isNumericMember(member, constants) {
  const annotation = member.type === 'MethodDefinition'
    ? member.kind === 'get' ? member.value.returnType : member.value.params[0]?.typeAnnotation
    : member.typeAnnotation;
  return annotation ? isNumericType(annotation.typeAnnotation) : member.type !== 'MethodDefinition' &&
    isNumericLiteral(resolveConstant(member.value, constants));
}

function findNumericProperties(program) {
  const results = [];
  const constants = moduleConstants(program);
  for (const classNode of classesOf(program)) {
    for (const { name, options, start, member } of reactiveProperties(classNode)) {
      const converter = resolveConstant(optionValue(options, 'converter'), constants);
      const holders = classNode.body.body.filter((candidate) =>
        candidate === member || (!candidate.static && memberName(candidate) === name));
      if (optionValue(options, 'type')?.name === 'Number' ||
        converter?.callee?.name === 'blankNumberConverter' ||
        (converter && holders.some((holder) => isNumericMember(holder, constants)))) results.push({ name, siteIndex: start });
    }
  }
  return results;
}

function importedGuardHelpers(program) {
  const imported = new Set();
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const module = /(?:\/internal\/|^\.\/)([\w-]+)(?:\.js)?$/u.exec(statement.source.value)?.[1];
    const helpers = GUARD_HELPERS.get(module);
    if (!helpers) continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type === 'ImportSpecifier' && specifier.importKind !== 'type' &&
          helpers.includes(specifier.imported.name)) imported.add(specifier.local.name);
    }
  }
  return imported;
}

function guardWindows(program, imports, lines, lineAt) {
  const windows = [];
  if (!imports.size) return windows;
  visitAst(program, (node) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier' || !imports.has(node.callee.name)) return;
    const from = Math.max(0, lineAt(node.start) - GUARD_CONTEXT_LINES);
    const to = lineAt(node.end) + GUARD_CONTEXT_LINES + 1;
    windows.push(lines.slice(from, to).join('\n'));
  });
  return windows;
}

// Only the preceding contiguous comment block can exempt a declaration.
const EXEMPTION_SCAN_LINES = 15;

function exemptionReason(lines, siteLine) {
  for (let offset = 1; offset <= EXEMPTION_SCAN_LINES; offset++) {
    const candidate = lines[siteLine - offset];
    if (candidate === undefined) break;
    if (candidate.trim() === '') continue;
    const exempted = EXEMPT_RE.exec(candidate);
    if (exempted) return exempted[1];
    if (!/^\s*\/\//.test(candidate)) break; // not part of a `//` comment block -- stop scanning
  }
  return null;
}

const sourceFiles = [...walkSources(componentsRoot), ...walkSources(internalRoot)].sort();

const flagged = [];
const exempted = [];
let guardedCount = 0;
let totalCount = 0;

for (const file of sourceFiles) {
  const source = fs.readFileSync(file, 'utf8');
  if (!source.includes('@property') && !/\bproperties\b/.test(source)) continue;
  const program = parseProgram(file, source);
  const properties = findNumericProperties(program);
  if (!properties.length) continue;
  const lines = source.split('\n');
  const lineAt = makeLineLookup(source);
  const relPath = path.relative(packageDir, file);

  const guardImports = importedGuardHelpers(program);
  const windows = guardWindows(program, guardImports, lines, lineAt);
  const seen = new Set();

  for (const { name, siteIndex } of properties) {
    // A getter/setter pair, or a property redeclared some other way, can otherwise produce the
    // same name twice for one file.
    if (seen.has(name)) continue;
    seen.add(name);
    totalCount += 1;

    const siteLine = lineAt(siteIndex);
    const reason = exemptionReason(lines, siteLine);
    if (reason) {
      exempted.push({ file: relPath, line: siteLine + 1, name, reason });
      continue;
    }

    const property = new RegExp(`\\b_?${escapeRegExp(name)}\\b`, 'u');
    if (windows.some((text) => property.test(text))) {
      guardedCount += 1;
      continue;
    }

    flagged.push({
      file: relPath,
      line: siteLine + 1,
      name,
      reason:
        guardImports.size === 0
          ? 'file does not import any internal/numbers.js finite-guard helper'
          : 'no finite-guard helper call found near this property in the file',
    });
  }
}

console.log(
  `Numeric guard check: ${totalCount} numeric propert${totalCount === 1 ? 'y' : 'ies'} found across ${sourceFiles.length} component and internal source files.`,
);
console.log(`  guarded (helper usage detected): ${guardedCount}`);
console.log(`  exempted (numeric-guard-exempt comment): ${exempted.length}`);
console.log(`  flagged (neither): ${flagged.length}`);

if (exempted.length > 0) {
  console.log('\nExemptions:');
  for (const item of exempted) console.log(`- ${item.file}:${item.line}: ${item.name} -- ${item.reason}`);
}

if (flagged.length > 0) {
  console.error(`\nNumeric guard check failed with ${flagged.length} finding(s):`);
  for (const item of flagged) console.error(`- ${item.file}:${item.line}: \`${item.name}\` -- ${item.reason}`);
  console.error(
    '\nEach numeric property must either call into a shared finite-number helper ' +
      '(finiteNumber/finiteRange/finiteInteger/finiteCount/finiteDuration from internal/numbers.js) ' +
      'somewhere in its file, or carry an inline exemption comment directly above its declaration:\n' +
      '  // numeric-guard-exempt: <short reason>\n',
  );
  process.exitCode = 1;
} else {
  console.log('\nNumeric guard check passed.');
}
