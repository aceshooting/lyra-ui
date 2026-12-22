#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { htmlCommentEnd } from './html-comments.mjs';
import { isMainModule } from './is-main-module.mjs';
import { parseProgram, visitAst } from './lib/ast.mjs';
import { walk } from './lib/fs-walk.mjs';

// Two complementary Lit template contracts for component runtime modules:
//
// 1. `live-binding`: controlled native `<input>`, `<textarea>`, and `<select>` bindings to
//    `.value=${...}` (and `<input .checked=${...}>`) must wrap the expression in Lit's `live()`
//    directive so user edits or browser resets cannot leave the DOM out of sync with the cached
//    Lit part value. Exempt with `// live-binding-exempt: <reason>`.
//
// 2. `strings-forwarding`: composed `<lr-*>` children whose implementation calls `.localize(...)`
//    should receive `.strings=${...}` from the parent template (unless decorative via
//    `aria-hidden="true"`) so host `.strings` overrides reach nested chrome. Exempt with
//    `// strings-forwarding-exempt: <reason>`.

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARKUP_TEMPLATE_TAGS = new Set(['html', 'staticHtml']);
const NON_EDITABLE_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file']);
const LIVE_EXEMPT_RE = /\/\/\s*live-binding-exempt:\s*(.+?)\s*$/;
const STRINGS_EXEMPT_RE = /\/\/\s*strings-forwarding-exempt:\s*(.+?)\s*$/;
const EXPR_PLACEHOLDER_RE = /^__LYRA_EXPR_(\d+)__$/;

function templateTagName(tag) {
  if (tag?.type === 'Identifier') return tag.name;
  if (tag?.type === 'MemberExpression' && !tag.computed && tag.property?.type === 'Identifier') {
    return tag.property.name;
  }
  return '';
}

function lineAtOffset(source, offset) {
  let line = 1;
  for (let index = 0; index < offset && index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

function lineOffsetInMarkup(markup, offset) {
  let lines = 0;
  for (let index = 0; index < offset && index < markup.length; index += 1) {
    if (markup.charCodeAt(index) === 10) lines += 1;
  }
  return lines;
}

function buildTemplateMarkup(quasi) {
  return quasi.quasis
    .map((part, index) => {
      const text = part.value?.cooked ?? part.value?.raw ?? '';
      return index < quasi.quasis.length - 1 ? `${text}__LYRA_EXPR_${index}__` : text;
    })
    .join('');
}

function findTagEnd(markup, start) {
  let quote = '';
  for (let index = start; index < markup.length; index += 1) {
    const ch = markup[index];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return index;
    }
  }
  return markup.length;
}

function parseTagBindings(attributeText) {
  const bindings = [];
  let index = 0;
  while (index < attributeText.length) {
    while (/\s/.test(attributeText[index] ?? '')) index += 1;
    if (index >= attributeText.length || attributeText[index] === '/') break;
    const start = index;
    while (index < attributeText.length && !/[\s=/>]/.test(attributeText[index])) index += 1;
    const rawName = attributeText.slice(start, index);
    while (/\s/.test(attributeText[index] ?? '')) index += 1;
    let rawValue = null;
    if (attributeText[index] === '=') {
      index += 1;
      while (/\s/.test(attributeText[index] ?? '')) index += 1;
      const quote = attributeText[index];
      if (quote === '"' || quote === "'") {
        index += 1;
        const valStart = index;
        while (index < attributeText.length && attributeText[index] !== quote) index += 1;
        rawValue = attributeText.slice(valStart, index);
        if (index < attributeText.length) index += 1;
      } else {
        const valStart = index;
        while (index < attributeText.length && !/[\s/>]/.test(attributeText[index])) index += 1;
        rawValue = attributeText.slice(valStart, index);
      }
    }
    if (!rawName || rawName.startsWith('__LYRA_EXPR_') || rawName.startsWith('...')) continue;
    const prefix = rawName[0];
    if (prefix === '@' || prefix === '#') continue;
    const exprMatch = rawValue ? EXPR_PLACEHOLDER_RE.exec(rawValue.trim()) : null;
    const exprIndex = exprMatch ? Number(exprMatch[1]) : -1;
    if (prefix === '.') {
      bindings.push({ kind: 'property', name: rawName.slice(1), display: rawName, value: rawValue, exprIndex });
    } else if (prefix === '?') {
      bindings.push({
        kind: 'boolean',
        name: rawName.slice(1).toLowerCase(),
        display: rawName,
        value: rawValue,
        exprIndex,
      });
    } else {
      bindings.push({
        kind: 'attribute',
        name: rawName.toLowerCase(),
        display: rawName,
        value: rawValue,
        exprIndex,
      });
    }
  }
  return bindings;
}

function parseOpeningTags(markup, baseLine) {
  const tags = [];
  let index = 0;
  while (index < markup.length) {
    const open = markup.indexOf('<', index);
    if (open < 0) break;
    if (markup.startsWith('<!--', open)) {
      index = htmlCommentEnd(markup, open);
      continue;
    }
    const next = markup[open + 1];
    if (next === '/' || next === '!' || next === '?') {
      index = findTagEnd(markup, open + 1) + 1;
      continue;
    }
    const nameMatch = /^[A-Za-z][A-Za-z0-9._:-]*/.exec(markup.slice(open + 1));
    if (!nameMatch) {
      index = open + 1;
      continue;
    }
    const name = nameMatch[0].toLowerCase();
    const nameEnd = open + 1 + nameMatch[0].length;
    const end = findTagEnd(markup, nameEnd);
    const line = baseLine + lineOffsetInMarkup(markup, open);
    if (name === 'input' || name === 'textarea' || name === 'select' || name.startsWith('lr-')) {
      tags.push({ tag: name, line, bindings: parseTagBindings(markup.slice(nameEnd, end)) });
    }
    index = end + 1;
  }
  return tags;
}

function isLiveCallExpression(expr) {
  if (!expr) return false;
  if (expr.type === 'ParenthesizedExpression') return isLiveCallExpression(expr.expression);
  if (expr.type !== 'CallExpression') return false;
  if (expr.callee?.type === 'Identifier' && expr.callee.name === 'live') return true;
  if (
    expr.callee?.type === 'MemberExpression' &&
    !expr.callee.computed &&
    expr.callee.property?.type === 'Identifier' &&
    expr.callee.property.name === 'live'
  ) {
    return true;
  }
  return false;
}

function hasInlineExemption(lines, lineNumber, pattern) {
  for (let index = lineNumber - 1; index >= 0 && lineNumber - 1 - index <= 5; index -= 1) {
    const text = lines[index] ?? '';
    const match = pattern.exec(text);
    if (match) return match[1];
  }
  return null;
}

function astCallsLocalize(program) {
  let found = false;
  visitAst(program, (node) => {
    if (found || node.type !== 'CallExpression') return;
    if (
      node.callee?.type === 'MemberExpression' &&
      !node.callee.computed &&
      node.callee.property?.type === 'Identifier' &&
      node.callee.property.name === 'localize'
    ) {
      found = true;
    }
  });
  return found;
}

/** Discover `<lr-*>` component tags whose runtime implementation calls `.localize(...)`. */
function discoverLocalizingTags(packageDir = defaultPackageDir) {
  const compRoot = path.join(path.resolve(packageDir), 'src', 'components');
  const localizing = new Set();
  if (!fs.existsSync(compRoot)) return localizing;

  const fileCache = new Map();
  function moduleLocalizes(filePath, visiting = new Set()) {
    const abs = path.resolve(filePath);
    if (fileCache.has(abs)) return fileCache.get(abs);
    if (visiting.has(abs) || !fs.existsSync(abs)) return false;
    const nextVisiting = new Set(visiting).add(abs);
    const source = fs.readFileSync(abs, 'utf8');
    const program = parseProgram(abs, source);
    let result = astCallsLocalize(program);
    if (!result) {
      for (const stmt of program.body) {
        if (stmt.type !== 'ImportDeclaration' && stmt.type !== 'ExportNamedDeclaration') continue;
        const spec = stmt.source?.value;
        if (!spec || !spec.startsWith('.')) continue;
        if (spec.endsWith('.styles.js') || spec.endsWith('.styles.ts')) continue;
        if (/\/lr-[a-z0-9-]+\.js$/.test(spec)) continue;
        const target = path.resolve(path.dirname(abs), spec.replace(/\.js$/, '.ts'));
        if (target.startsWith(compRoot) && fs.existsSync(target) && moduleLocalizes(target, nextVisiting)) {
          result = true;
          break;
        }
      }
    }
    fileCache.set(abs, result);
    return result;
  }

  for (const entry of fs.readdirSync(compRoot)) {
    if (!entry.startsWith('lr-') || !entry.endsWith('.ts')) continue;
    const tag = entry.slice(0, -3);
    const regSource = fs.readFileSync(path.join(compRoot, entry), 'utf8');
    const match = /from\s+['"](\.[^'"]+)['"]/.exec(regSource);
    if (!match) continue;
    const classFile = path.resolve(compRoot, match[1].replace(/\.js$/, '.ts'));
    if (moduleLocalizes(classFile)) localizing.add(tag);
  }
  return localizing;
}

/**
 * Analyze a single runtime TypeScript source file for:
 * - controlled native `<input>`, `<textarea>`, `<select>` bindings missing `live()`
 * - composed localizing `<lr-*>` children missing `.strings` forwarding
 */
export function analyzeLiveAndStringsSource(
  source,
  file = 'component.class.ts',
  { localizingTags = new Set(), checkLive = true, checkStrings = true } = {},
) {
  const program = parseProgram(file, source);
  const lines = source.split('\n');
  const findings = [];
  const exempted = [];
  const stats = {
    templates: 0,
    nativeControlledBindings: 0,
    liveCoveredBindings: 0,
    composedLocalizingChildren: 0,
    stringsForwardedChildren: 0,
  };

  visitAst(program, (node) => {
    if (node.type !== 'TaggedTemplateExpression') return;
    if (!MARKUP_TEMPLATE_TAGS.has(templateTagName(node.tag))) return;
    stats.templates += 1;
    const baseLine = lineAtOffset(source, node.quasi.start ?? 0);
    const markup = buildTemplateMarkup(node.quasi);
    const tags = parseOpeningTags(markup, baseLine);

    for (const entry of tags) {
      if (checkLive && (entry.tag === 'input' || entry.tag === 'textarea' || entry.tag === 'select')) {
        let inputType = '';
        if (entry.tag === 'input') {
          const typeBinding = entry.bindings.find((b) => b.kind === 'attribute' && b.name === 'type');
          inputType = typeBinding?.value?.trim().toLowerCase() ?? '';
          if (inputType && NON_EDITABLE_INPUT_TYPES.has(inputType)) {
            continue;
          }
        }
        const checkableInput = entry.tag === 'input' && (inputType === 'checkbox' || inputType === 'radio');
        for (const binding of entry.bindings) {
          if (binding.kind !== 'property') continue;
          const isCheckedOnInput = entry.tag === 'input' && binding.name === 'checked';
          const isValue = binding.name === 'value' && !checkableInput;
          if (!isValue && !isCheckedOnInput) continue;
          stats.nativeControlledBindings += 1;

          const expr = binding.exprIndex >= 0 ? node.quasi.expressions[binding.exprIndex] : null;
          if (isLiveCallExpression(expr)) {
            stats.liveCoveredBindings += 1;
            continue;
          }
          const exemptReason = hasInlineExemption(lines, entry.line, LIVE_EXEMPT_RE);
          const key = `live:${file}:${entry.tag}.${binding.name}@${entry.line}`;
          if (exemptReason) {
            exempted.push({ rule: 'live-binding', file, line: entry.line, key, reason: exemptReason });
            continue;
          }
          findings.push({
            rule: 'live-binding',
            file,
            line: entry.line,
            tag: entry.tag,
            binding: binding.display,
            key: `live:${file}:${entry.tag}.${binding.name}`,
            message:
              `[live-binding] ${file}:${entry.line} <${entry.tag}> binds ${binding.display} without Lit live() directive`,
          });
        }
      }

      if (checkStrings && entry.tag.startsWith('lr-') && localizingTags.has(entry.tag)) {
        const isDecorative = entry.bindings.some(
          (b) => b.kind === 'attribute' && b.name === 'aria-hidden' && b.value?.trim().toLowerCase() === 'true',
        );
        if (isDecorative) continue;
        stats.composedLocalizingChildren += 1;

        const hasStrings = entry.bindings.some((b) => b.kind === 'property' && b.name === 'strings');
        if (hasStrings) {
          stats.stringsForwardedChildren += 1;
          continue;
        }
        const exemptReason = hasInlineExemption(lines, entry.line, STRINGS_EXEMPT_RE);
        if (exemptReason) {
          exempted.push({
            rule: 'strings-forwarding',
            file,
            line: entry.line,
            key: `strings:${file}:${entry.tag}`,
            reason: exemptReason,
          });
          continue;
        }
        findings.push({
          rule: 'strings-forwarding',
          file,
          line: entry.line,
          tag: entry.tag,
          key: `strings:${file}:${entry.tag}`,
          message:
            `[strings-forwarding] ${file}:${entry.line} composed localizing child <${entry.tag}> does not forward .strings`,
        });
      }
    }
  });

  return { findings, exempted, stats };
}

/** Scan all runtime component and internal modules under `packageDir`. */
export function analyzeLiveAndStrings({
  packageDir = defaultPackageDir,
  baselinePath,
  only,
} = {}) {
  const absolutePackageDir = path.resolve(packageDir);
  const checkLive = !only || only === 'live';
  const checkStrings = !only || only === 'strings';
  const localizingTags = checkStrings ? discoverLocalizingTags(absolutePackageDir) : new Set();

  const roots = [
    path.join(absolutePackageDir, 'src', 'components'),
    path.join(absolutePackageDir, 'src', 'internal'),
  ];
  const files = roots
    .flatMap((root) => (fs.existsSync(root) ? walk(root) : []))
    .filter((file) => file.endsWith('.ts') && !/\.(?:test|stories|styles|d)\.ts$/.test(file))
    .sort();

  const baseline = baselinePath && fs.existsSync(baselinePath)
    ? new Set(JSON.parse(fs.readFileSync(baselinePath, 'utf8')))
    : null;

  const allFindings = [];
  const exempted = [];
  const totals = {
    files: files.length,
    localizingTags: localizingTags.size,
    templates: 0,
    nativeControlledBindings: 0,
    liveCoveredBindings: 0,
    composedLocalizingChildren: 0,
    stringsForwardedChildren: 0,
  };

  for (const absoluteFile of files) {
    const source = fs.readFileSync(absoluteFile, 'utf8');
    if (!source.includes('html`') && !source.includes('staticHtml`')) continue;
    const relativeFile = path.relative(absolutePackageDir, absoluteFile).split(path.sep).join('/');
    const result = analyzeLiveAndStringsSource(source, relativeFile, {
      localizingTags,
      checkLive,
      checkStrings,
    });
    totals.templates += result.stats.templates;
    totals.nativeControlledBindings += result.stats.nativeControlledBindings;
    totals.liveCoveredBindings += result.stats.liveCoveredBindings;
    totals.composedLocalizingChildren += result.stats.composedLocalizingChildren;
    totals.stringsForwardedChildren += result.stats.stringsForwardedChildren;
    allFindings.push(...result.findings);
    exempted.push(...result.exempted);
  }

  const findings = baseline
    ? allFindings.filter((item) => !baseline.has(item.key))
    : allFindings;

  const presentKeys = new Set(allFindings.map((item) => item.key));
  const staleBaseline = baseline ? [...baseline].filter((key) => !presentKeys.has(key)).sort() : [];

  return {
    findings,
    allFindings,
    exempted,
    staleBaseline,
    stats: {
      ...totals,
      findings: findings.length,
      totalFindings: allFindings.length,
      exempted: exempted.length,
    },
  };
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function runCli() {
  const packageDir = path.resolve(optionValue('--package-dir') ?? defaultPackageDir);
  const baselinePath = optionValue('--baseline') ? path.resolve(process.cwd(), optionValue('--baseline')) : undefined;
  const writeBaselinePath = optionValue('--write-baseline')
    ? path.resolve(process.cwd(), optionValue('--write-baseline'))
    : undefined;
  const only = optionValue('--only');
  const reportOnly = process.argv.includes('--report');
  const { findings, allFindings, staleBaseline, stats } = analyzeLiveAndStrings({ packageDir, baselinePath, only });

  if (writeBaselinePath) {
    const keys = [...new Set(allFindings.map((item) => item.key))].sort();
    fs.writeFileSync(writeBaselinePath, `${JSON.stringify(keys, null, 2)}\n`);
    console.log(`Wrote ${keys.length} live-and-strings baseline entries to ${writeBaselinePath}.`);
    return;
  }

  if (findings.length > 0 || staleBaseline.length > 0) {
    const out = reportOnly ? console.log : console.error;
    if (findings.length > 0) {
      out(`Live binding and strings forwarding check found ${findings.length} finding(s):`);
      for (const finding of findings) out(`- ${finding.message}`);
    }
    if (staleBaseline.length > 0) {
      out(`Baseline contains ${staleBaseline.length} stale entry(ies):`);
      for (const key of staleBaseline) out(`- ${key}`);
    }
    out(
      `Scanned ${stats.files} files (${stats.templates} templates): ` +
        `${stats.liveCoveredBindings}/${stats.nativeControlledBindings} controlled native bindings use live(); ` +
        `${stats.stringsForwardedChildren}/${stats.composedLocalizingChildren} composed localizing children forward .strings.`,
    );
    if (!reportOnly) process.exitCode = 1;
    return;
  }

  console.log(
    `Live binding and strings forwarding check passed: ${stats.files} files, ` +
      `${stats.liveCoveredBindings}/${stats.nativeControlledBindings} live() bindings, ` +
      `${stats.stringsForwardedChildren}/${stats.composedLocalizingChildren} .strings-forwarded children.`,
  );
}

if (isMainModule(import.meta.url)) runCli();
