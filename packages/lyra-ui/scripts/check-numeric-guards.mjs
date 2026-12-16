// Usage: node check-numeric-guards.mjs [packageDir]
//
// Guards against a bug class that has already hit this package twice: a numeric reactive
// property (`type: Number`, or a converter on a property typed `number`) reaches layout/timer/simulation math while `NaN`, non-finite, or
// unbounded, because it bypasses the shared finite-number normalization layer at
// `src/internal/numbers.ts` (`finiteNumber`/`finiteRange`/`finiteInteger`/`finiteCount`/
// `finiteDuration`). That layer was built specifically to make this class of bug impossible; a
// new numeric property that never calls into it can silently reintroduce it.
// This is a *heuristic*, textual check, not a dataflow analysis -- deliberately, to match the
// pragmatic style of scripts/check-style-policy.mjs's own regex-based checks. It cannot know
// whether a given numeric property genuinely needs bounds (an opaque pass-through id, or a value
// already validated by a native HTML input type, doesn't). For those, add an inline
//   // numeric-guard-exempt: <short reason>
// comment directly above the property declaration (or, for a `static properties = { ... }`
// entry, directly above that entry's key). A property with neither guard-helper usage nor an
// exemption comment hard-fails; one with an exemption comment is reported but does not fail --
// matching how this script's sibling checks (e.g. check-component-coverage.mjs's
// scripts/component-coverage.json allowlist, which pairs every exception with its own documented
// `reason`) require an exception to be explicit and self-documenting rather than silent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProgram } from './lib/ast.mjs';
import { classesOf, memberName, optionValue, reactiveProperties, unwrapExpression } from './lib/class-members.mjs';
import { walk } from './lib/fs-walk.mjs';

const packageDir = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const componentsRoot = path.join(packageDir, 'src', 'components');
const internalRoot = path.join(packageDir, 'src', 'internal');

// The provider-paging normalizers in `src/internal/source-paging.ts` are thin `finiteInteger`
// wrappers shared by every `sourcePage`/`sourcePageSize` host, so they count as guard helpers too.
// So do the length-limit, calendar-month and histogram-bin normalizers, whose result is always
// bounded (or no limit). `lengthLimitConverter` and `lengthViolations` deliberately do not count: the
// converter passes non-finite numbers through, and a validity test guards no other use of the limit.
const GUARD_HELPERS = [
  'finiteNumber', 'finiteRange', 'finiteInteger', 'finiteCount', 'finiteDuration',
  'normalizeSourcePage', 'normalizeSourcePageSize', 'displayedSourcePage', 'sourcePageOfRecord',
  'normalizeLengthLimit', 'normalizeCalendarMonths', 'normalizeHistogramBinCount',
];
const GUARD_IMPORT_RE =
  /import\s*\{([^}]*)\}\s*from\s*['"][^'"]*(?:\/internal\/|\.\/)(?:numbers|source-paging|length-constraints|calendar-core|histogram-bin)(?:\.js)?['"]/g;
const GUARD_CALL_RE =
  /\b(?:finite(?:Number|Range|Integer|Count|Duration)|normalizeSourcePage(?:Size)?|displayedSourcePage|sourcePageOfRecord|normalize(?:LengthLimit|CalendarMonths|HistogramBinCount))\s*\(/g;
const EXEMPT_RE = /^\s*\/\/\s*numeric-guard-exempt:\s*(.+?)\s*$/;

// How many lines around a guard-helper call site count as "near" a property's own name for the
// proximity check -- generous on purpose (low false-positive rate matters more than precision
// here): real usages in this codebase range from "same line" (e.g. `this._min = finiteNumber(
// next, 0);`) to a couple of lines apart (a raw value read into a local a line or two above the
// call that consumes it).
const LOOKBACK_LINES = 6;
const LOOKAHEAD_LINES = 6;

const walkSources = (directory) =>
  walk(directory).filter((file) => {
    const name = path.basename(file);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.stories.ts') && !name.endsWith('.d.ts');
  });

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Returns the index of the bracket matching the one at `openIndex` (which must contain
// `openChar`), by simple depth counting. Doesn't special-case string/comment contents, which is
// fine for this file's targets: flat `@property({ ... })` option objects and `static properties`
// blocks, none of which currently (or plausibly) embed unbalanced brackets inside a string.
function matchBalanced(source, openIndex, openChar, closeChar) {
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    if (source[i] === openChar) depth++;
    else if (source[i] === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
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

/**
 * Finds every numeric reactive property in `source`: one whose options say `type: Number`, or one
 * with a `converter` (which replaces `type`, whatever the converter is called) whose class member
 * is typed or initialized as a number, directly or through a same-module `const`. Covers decorators and `static properties` with any
 * TypeScript modifiers. Returns `{ name, siteIndex }[]`, where `siteIndex` is the character offset
 * of the decorator/entry (used to find an exemption comment directly above it).
 */
function findNumericProperties(file, source) {
  if (!source.includes('@property') && !/\bproperties\b/.test(source)) return [];
  const results = [];
  const program = parseProgram(file, source);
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

function importedGuardHelpers(source) {
  const imported = new Set();
  let match;
  GUARD_IMPORT_RE.lastIndex = 0;
  while ((match = GUARD_IMPORT_RE.exec(source))) {
    for (const rawName of match[1].split(',')) {
      const name = rawName.trim();
      if (GUARD_HELPERS.includes(name)) imported.add(name);
    }
  }
  return imported;
}

/** Heuristic proximity check: does `propName` (allowing for a `_propName` private-backing-field
 *  spelling, this codebase's convention for a property with a hand-written accessor) appear
 *  within a few lines of some call to one of the finite* guard helpers, anywhere in the file? */
function hasNearbyGuardUsage(source, lines, lineAt, propName) {
  const propRe = new RegExp(`\\b_?${escapeRegExp(propName)}\\b`);
  GUARD_CALL_RE.lastIndex = 0;
  let match;
  while ((match = GUARD_CALL_RE.exec(source))) {
    const callLine = lineAt(match.index);
    const openParenIndex = match.index + match[0].length - 1;
    const closeParenIndex = matchBalanced(source, openParenIndex, '(', ')');
    const callEndLine = closeParenIndex === -1 ? callLine : lineAt(closeParenIndex);
    const from = Math.max(0, callLine - LOOKBACK_LINES);
    const to = Math.min(lines.length - 1, callEndLine + LOOKAHEAD_LINES);
    const windowText = lines.slice(from, to + 1).join('\n');
    if (propRe.test(windowText)) return true;
  }
  return false;
}

// How far up to keep scanning through a contiguous run of blank/`//`-comment lines looking for
// the marker -- generous enough to cover a multi-line reason (the marker need not be the single
// line directly touching the declaration, just somewhere in the `//` comment block immediately
// above it), but stops the instant it hits anything else (code, or a `/** ... */` doc comment),
// so it can't reach past an unrelated previous property.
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
  const lines = source.split('\n');
  const lineAt = makeLineLookup(source);
  const relPath = path.relative(packageDir, file);

  const properties = findNumericProperties(file, source);
  if (properties.length === 0) continue;

  const guardImports = importedGuardHelpers(source);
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

    const guarded = guardImports.size > 0 && hasNearbyGuardUsage(source, lines, lineAt, name);
    if (guarded) {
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
