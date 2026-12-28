#!/usr/bin/env node
import { isMainModule } from './is-main-module.mjs';

// An icon in a button-like box must sit exactly on the box's centre. Two things decide that, and
// this gate checks both:
//
// 1. The glyph itself. Every built-in glyph (src/internal/icons.ts and the named `lr-icon` glyphs)
//    shares a 24-unit viewBox, so its ink must be centred on (12, 12): a glyph drawn off-centre
//    stays off-centre however carefully its box centres it.
// 2. The box. An icon-only control (a `<button>`, `role="button"` or `tabindex="0"` element with a
//    `part=` whose content is only a glyph) must take `iconCentring` from
//    src/internal/icon-centring.styles.ts (directly, or through the icon-only `iconActionStyles`
//    recipe of src/internal/icon-action.styles.ts) in a rule for one of its part names. Flex alignment alone
//    is not enough: an inline wrapper around the svg keeps a line box whose inherited line-height
//    and baseline gap move the glyph off the centre by a pixel or two.
//
// Like check-hit-area.mjs (whose template scanner this reuses) the template side is a text
// heuristic: a control that is centred some other way says so with an `icon-centring-exempt:
// <reason>` comment within the five lines above its opening tag. The rendered result is measured
// by the src/icon-centring-*.test.ts files in all three engines.
//
// Run: node scripts/check-icon-centring.mjs

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { componentRuntimeModules } from './lib/component-runtime-modules.mjs';
import { inkBox } from './lib/svg-ink-box.mjs';
import {
  SVG_GEOMETRY_TAGS,
  extractBalanced,
  findMatchingClose,
  isRoleButton,
  isTabindexZero,
  lastCompound,
  lineAt,
  openTags,
  parseRuleBlocks,
  partSelectorMatches,
  resolvePartNames,
  resolveStylesSources,
  splitTopLevel,
  stripComments,
} from './check-hit-area.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ESCAPE_HATCH = 'icon-centring-exempt:';
/** Largest ink-centre offset, in viewBox units, a built-in glyph may have (0.01px at 16px). */
export const GLYPH_TOLERANCE = 0.02;
const VIEW_BOX_CENTRE = 12;
const MARKER = 'lr-icon-centring: applied;';

// ---- glyph geometry ---------------------------------------------------------

function stringConstants(source) {
  return Object.fromEntries([...source.matchAll(/export const (\w+) = '([^']*)'/g)].map((m) => [m[1], m[2]]));
}

/**
 * Every built-in glyph as `{ name, markup }`: each `export function *Icon()` of icons.ts (both
 * variants of a direction-parameterised glyph) and each named path of `lr-icon`.
 */
export function builtInGlyphs(root = packageDir) {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const constants = stringConstants(read('src/internal/icon-paths.ts'));
  const substitute = (text) => text.replace(/\$\{(\w+)\}/g, (match, name) => (name in constants ? `"${constants[name]}"` : match));
  const glyphs = [];
  const icons = read('src/internal/icons.ts');
  for (const [, name, body] of icons.matchAll(/export function (\w+Icon)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)) {
    // A glyph that picks its path data from a ternary is measured once per branch.
    const choices = [...body.matchAll(/const (\w+) = [^?;]+\?\s*'([^']*)'\s*:\s*'([^']*)'/g)];
    const variants = choices.length ? [1, 2] : [0];
    for (const branch of variants) {
      let markup = substitute(body);
      for (const choice of choices) markup = markup.replaceAll(`\${${choice[1]}}`, `"${choice[branch + 1]}"`);
      glyphs.push({ name: choices.length ? `${name}#${branch}` : name, markup });
    }
  }
  // `<lr-icon>`'s default library is the shared BUILTIN_ICON_PATHS table.
  const builtins = read('src/internal/builtin-icons.ts');
  const start = builtins.indexOf('export const BUILTIN_ICON_PATHS');
  const table = builtins.slice(start, builtins.indexOf('};', start));
  for (const [, name, literal, constant] of table.matchAll(/^\s*'?([\w-]+)'?:\s*(?:'([^']*)'|(\w+)),/gm)) {
    glyphs.push({ name: `lr-icon:${name}`, markup: `<path d="${literal ?? constants[constant]}">` });
  }
  return glyphs;
}

/** One finding per glyph whose ink box is not centred in the 24-unit viewBox. */
export function glyphCentringFindings(glyphs, tolerance = GLYPH_TOLERANCE) {
  const findings = [];
  for (const { name, markup } of glyphs) {
    const box = inkBox(markup);
    if (!Number.isFinite(box.cx) || !Number.isFinite(box.cy)) {
      findings.push(`${name}: no measurable geometry`);
      continue;
    }
    const dx = box.cx - VIEW_BOX_CENTRE;
    const dy = box.cy - VIEW_BOX_CENTRE;
    if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) {
      findings.push(`${name}: ink centre (${box.cx.toFixed(3)}, ${box.cy.toFixed(3)}) is off the viewBox centre by (${dx.toFixed(3)}, ${dy.toFixed(3)}) units`);
    }
  }
  return findings;
}

// ---- icon-only controls -------------------------------------------------------

const ICON_EVIDENCE = /\b\w*Icon\(|<lr-icon\b|<svg\b|<slot\b[^>]*\bname=["'][\w-]*icon["']/;

/** Replaces every balanced `${...}` interpolation `drop` accepts with `replace(expression)`. */
function dropInterpolations(text, drop, replace = () => ' ') {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '$' && text[i + 1] === '{') {
      const balanced = extractBalanced(text, i + 2, '{', '}');
      if (!balanced) return out + text.slice(i);
      const whole = text.slice(i, balanced.end + 1);
      out += drop(balanced.content) ? replace(balanced.content) : whole;
      i = balanced.end + 1;
      continue;
    }
    out += text[i];
    i += 1;
  }
  return out;
}

/** Removes each element named `tagName` (open tag, content and close tag) that `drop` accepts. */
function dropElements(text, tagName, drop = () => true) {
  for (;;) {
    let changed = false;
    for (const tag of openTags(text)) {
      if (tag.tagName.toLowerCase() !== tagName || !drop(tag)) continue;
      const close = findMatchingClose(text, tag.tagName, tag.contentStart);
      text = text.slice(0, tag.tagStart) + (close ? text.slice(close.end) : text.slice(tag.contentStart));
      changed = true;
      break;
    }
    if (!changed) return text;
  }
}

/**
 * Whether the template content between a control's tags renders only a glyph: it shows icon
 * evidence, and nothing but whitespace is left once the glyph, its `<purpose>-icon` slot, its
 * inert or aria-hidden wrapper and interpolations that render an icon are removed.
 */
export function rendersOnlyAGlyph(content) {
  if (!ICON_EVIDENCE.test(content)) return false;
  let rest = dropInterpolations(content, (expression) => ICON_EVIDENCE.test(expression));
  rest = dropElements(rest, 'svg');
  rest = dropElements(rest, 'lr-icon');
  rest = dropElements(rest, 'slot', (tag) => /\bname=["'][\w-]*icon["']/.test(tag.attrText));
  rest = dropElements(rest, 'span', (tag) => /aria-hidden\s*=\s*["']true["']/.test(tag.attrText));
  // A wrapper span left empty once its glyph is gone (`<span part="x-icon">${icon}</span>`) is part
  // of the glyph too; nested wrappers empty out one level per pass.
  for (let previous = ''; previous !== rest;) {
    previous = rest;
    rest = rest.replace(/<span\b(?:[^>"'$]|"[^"]*"|'[^']*'|\$\{[^{}]*\})*>\s*<\/span\s*>/g, ' ');
  }
  return rest.trim() === '';
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrites a stylesheet so each use of the shared centring rule becomes a plain marker
 * declaration the rule parser can see: `${iconCentring}` and the icon-only `iconActionStyles(selector)`
 * recipe (which applies it), under whatever local names the file imports them. The `iconAction`
 * fragment does not count: it also styles labelled actions, which keep their line box.
 */
export function markCentring(source) {
  const names = { fragment: new Set(), recipe: new Set() };
  for (const [, specifiers, module] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const isCentring = /(?:^|\/)icon-centring\.styles\.js$/.test(module);
    const isAction = /(?:^|\/)icon-action\.styles\.js$/.test(module);
    if (!isCentring && !isAction) continue;
    for (const specifier of specifiers.split(',')) {
      const [imported, local = imported] = specifier.trim().split(/\s+as\s+/).map((part) => part.trim());
      if (!imported) continue;
      if (isCentring && imported === 'iconCentring') names.fragment.add(local);
      if (isAction && imported === 'iconActionStyles') names.recipe.add(local);
    }
  }
  if (/\bexport const iconCentring = css`/.test(source)) names.fragment.add('iconCentring');
  let out = source;
  for (const name of names.fragment) out = out.replace(new RegExp(`\\$\\{\\s*${escapeRegExp(name)}\\s*\\}`, 'g'), MARKER);
  if (names.recipe.size === 0) return out;
  const recipe = new RegExp(`^\\s*(?:${[...names.recipe].map(escapeRegExp).join('|')})\\(\\s*(['"])((?:(?!\\1).)+)\\1`);
  return dropInterpolations(out, (expression) => recipe.test(expression), (expression) => `${expression.match(recipe)[2]} { ${MARKER} }`);
}

function partUsesCentring(styleSources, partName, value) {
  for (const css of styleSources) {
    for (const block of parseRuleBlocks(css)) {
      if (!block.body.includes(MARKER)) continue;
      const selectors = splitTopLevel(block.selector, /,/g);
      if (selectors.some((selector) => partSelectorMatches(lastCompound(selector), partName, value))) return true;
    }
  }
  return false;
}

function hasEscapeHatch(rawLines, tagLineNumber) {
  for (let i = Math.max(0, tagLineNumber - 6); i < tagLineNumber; i += 1) {
    if (rawLines[i]?.includes(ESCAPE_HATCH)) return true;
  }
  return false;
}

/**
 * Finds the icon-only controls of one class source and reports each whose part names have no
 * rule taking the shared centring rule.
 */
export function checkIconCentringFixture(rawSource, rawStyleSources, relPath = 'fixture.class.ts') {
  const source = stripComments(rawSource);
  const rawLines = rawSource.split('\n');
  // A class file may carry its own css`` sheet beside the adopted ones.
  const styleSources = [...rawStyleSources, rawSource].map((css) => stripComments(markCentring(css)));
  const errors = [];
  const controls = [];
  let exemptCount = 0;
  for (const tag of openTags(source)) {
    if (SVG_GEOMETRY_TAGS.has(tag.tagName.toLowerCase())) continue;
    if (tag.tagName.toLowerCase() !== 'button' && !isRoleButton(tag.attrText) && !isTabindexZero(tag.attrText)) continue;
    const partNames = resolvePartNames(tag.attrText, source);
    if (partNames.length === 0) continue;
    const close = findMatchingClose(source, tag.tagName, tag.contentStart);
    if (!close || !rendersOnlyAGlyph(source.slice(tag.contentStart, close.start))) continue;
    const line = lineAt(source, tag.tagStart);
    const shown = partNames.map((group) => group.join(' ')).join(' | ');
    if (hasEscapeHatch(rawLines, line)) {
      exemptCount += 1;
      continue;
    }
    controls.push({ file: relPath, line, part: shown });
    for (const group of partNames) {
      if (group.some((partName) => partUsesCentring(styleSources, partName, group.join(' ')))) continue;
      errors.push(`${relPath}:${line}: <${tag.tagName} part="${group.join(' ')}"> renders only a glyph but no rule for its part takes iconCentring (src/internal/icon-centring.styles.ts)`);
    }
  }
  return { errors, controls, exemptCount };
}

function sourceFiles(root = packageDir) {
  return [
    ...componentRuntimeModules(path.join(root, 'src', 'components'), { recursive: true }),
    ...componentRuntimeModules(path.join(root, 'src', 'internal'), { recursive: true }),
  ].sort();
}

/** Runs both halves over the package; returns every finding and the icon-only controls found. */
export function checkIconCentring(root = packageDir) {
  const errors = glyphCentringFindings(builtInGlyphs(root));
  const controls = [];
  let exemptCount = 0;
  for (const file of sourceFiles(root)) {
    const raw = fs.readFileSync(file, 'utf8');
    const relPath = path.relative(root, file).replaceAll(path.sep, '/');
    const result = checkIconCentringFixture(raw, resolveStylesSources(file, raw), relPath);
    errors.push(...result.errors);
    controls.push(...result.controls);
    exemptCount += result.exemptCount;
  }
  return { errors, controls, exemptCount };
}

if (isMainModule(import.meta.url)) {
  const { errors, controls, exemptCount } = checkIconCentring();
  if (process.argv.includes('--list')) for (const control of controls) console.log(`${control.file}:${control.line} ${control.part}`);
  if (errors.length) {
    console.error(`Icon centring failed with ${errors.length} finding(s):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(`Icon centring passed: every built-in glyph is centred and ${controls.length} icon-only control(s) take iconCentring (${exemptCount} exempted).`);
  }
}
