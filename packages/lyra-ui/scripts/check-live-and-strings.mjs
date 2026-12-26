#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainModule } from './is-main-module.mjs';
import { parseProgram, visitAst } from './lib/ast.mjs';
import {
  optionValue,
  parseCheckerCliOptions,
  resolvePackageSourceRoots,
} from './lib/checker-cli.mjs';
import { walk } from './lib/fs-walk.mjs';
import { extractLitTemplateTags } from './lib/lit-template-tags.mjs';

// Two complementary Lit template contracts for component runtime modules:
//
// 1. `live-binding`: controlled native `<input>`, `<textarea>`, and `<select>` bindings to
//    `.value=${...}` (and `<input .checked=${...}>`) must wrap the expression in Lit's `live()`
//    directive (or `liveBooleanProperty()` for boolean `.checked` bindings, which preserves `live()`
//    semantics while keeping SSR bare-attribute serialization safe) so user edits or browser resets
//    cannot leave the DOM out of sync with the cached Lit part value. Exempt with
//    `// live-binding-exempt: <reason>`.
//
// 2. `strings-forwarding`: composed `<lr-*>` children whose implementation calls `.localize(...)`
//    should receive `.strings=${...}` from the parent template (unless decorative via
//    `aria-hidden="true"`) so host `.strings` overrides reach nested chrome. Exempt with
//    `// strings-forwarding-exempt: <reason>`.

const defaultPackageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NON_EDITABLE_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file']);
const LIVE_EXEMPT_RE = /\/\/\s*live-binding-exempt:\s*(.+?)\s*$/;
const STRINGS_EXEMPT_RE = /\/\/\s*strings-forwarding-exempt:\s*(.+?)\s*$/;

function isLiveCallExpression(expr, bindingName = '') {
  if (!expr) return false;
  if (expr.type === 'ParenthesizedExpression') return isLiveCallExpression(expr.expression, bindingName);
  if (expr.type !== 'CallExpression') return false;
  const calleeName =
    expr.callee?.type === 'Identifier'
      ? expr.callee.name
      : expr.callee?.type === 'MemberExpression' &&
          !expr.callee.computed &&
          expr.callee.property?.type === 'Identifier'
        ? expr.callee.property.name
        : null;
  if (calleeName === 'live') return true;
  if (bindingName === 'checked' && calleeName === 'liveBooleanProperty') return true;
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
  const absolutePackageDir = path.resolve(packageDir);
  const compRoot = path.join(absolutePackageDir, 'src', 'components');
  const localizing = new Set();

  // Companion packages without `src/components/lr-*.ts` compose `@aceshooting/lyra-ui` tags.
  if (!fs.existsSync(compRoot) && absolutePackageDir !== defaultPackageDir) {
    const coreTags = discoverLocalizingTags(defaultPackageDir);
    for (const tag of coreTags) localizing.add(tag);
  }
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
    const candidates = [...regSource.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)]
      .map((m) => m[1])
      .filter((spec) => !/^\.\/lr-[a-z0-9-]+\.js$/.test(spec));
    const classSpecs = candidates.filter(
      (spec) => spec.endsWith('.class.js') || spec.endsWith('.class.ts'),
    );
    const targets = classSpecs.length > 0 ? classSpecs : candidates;
    if (targets.some((spec) => moduleLocalizes(path.resolve(compRoot, spec.replace(/\.js$/, '.ts'))))) {
      localizing.add(tag);
    }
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
  const extracted = extractLitTemplateTags(source, file, {
    filter: (name) => name === 'input' || name === 'textarea' || name === 'select' || name.startsWith('lr-'),
  });
  const lines = source.split('\n');
  const findings = [];
  const exempted = [];
  const stats = {
    templates: extracted.templates,
    nativeControlledBindings: 0,
    liveCoveredBindings: 0,
    composedLocalizingChildren: 0,
    stringsForwardedChildren: 0,
  };

  for (const entry of extracted.tags) {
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

        const expr = binding.exprIndex >= 0 ? entry.expressions[binding.exprIndex] : null;
        if (isLiveCallExpression(expr, binding.name)) {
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

  const roots = resolvePackageSourceRoots(absolutePackageDir);
  const files = roots
    .flatMap((root) => walk(root))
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

function runCli() {
  const { packageDir, baselinePath, writeBaselinePath, reportOnly } = parseCheckerCliOptions(defaultPackageDir);
  const only = optionValue('--only');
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
