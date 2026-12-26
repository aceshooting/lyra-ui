import { createRequire } from 'node:module';
import { lineAtOffset, parseProgram, visitAst } from './ast.mjs';

function loadCssTree() {
  const candidates = [
    () => createRequire(import.meta.url)('css-tree'),
    () => createRequire(new URL('../../package.json', import.meta.url))('css-tree'),
    () => createRequire(new URL('../../../../package.json', import.meta.url))('css-tree'),
    () => {
      const flagsRequire = createRequire(new URL('../../../lyra-flags/package.json', import.meta.url));
      const svgoRequire = createRequire(flagsRequire.resolve('svgo'));
      return svgoRequire('css-tree');
    },
  ];
  let lastError;
  for (const load of candidates) {
    try {
      return load();
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Unable to resolve css-tree: ${lastError?.message ?? String(lastError)}`);
}

export const csstree = loadCssTree();

const FORCED_COLORS_SELECTED_CSS =
  '@media (forced-colors: active) { ' +
  "[aria-selected='true']:where(:not(:disabled):not([aria-disabled='true'])), " +
  "[aria-current]:not([aria-current='false']):where(:not(:disabled):not([aria-disabled='true'])), " +
  "[aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])), " +
  "[aria-checked='true']:where(:not(:disabled):not([aria-disabled='true'])), " +
  "[data-selected]:where(:not(:disabled):not([aria-disabled='true'])), " +
  "[data-current]:where(:not(:disabled):not([aria-disabled='true'])), " +
  "[data-active]:where(:not(:disabled):not([aria-disabled='true'])) " +
  '{ forced-color-adjust: none; background-color: Highlight; color: HighlightText; } }';

const FORCED_COLORS_DATA_FILL_CSS =
  '@media (forced-colors: active) { ' +
  "[data-fill], [part~='fill'] { forced-color-adjust: none; background-color: var(--_lr-forced-data-fill, Highlight); border: var(--lr-border-width-thin) solid CanvasText; } }";

const ICON_ACTION_HOVER_CSS =
  'background: var(--lr-icon-button-hover-bg, var(--_lr-icon-button-background-hover-default, var(--_lyra-expr))); ' +
  'color: var(--lr-icon-button-hover-color, inherit); ' +
  '@media (forced-colors: active) { forced-color-adjust: none; background: Highlight; color: HighlightText; }';

const ICON_ACTION_ACTIVE_CSS =
  'background: var(--lr-icon-button-active-bg, var(--_lr-icon-button-background-active-default, var(--_lyra-expr))); ' +
  'color: var(--lr-icon-button-active-color, inherit); ' +
  '@media (forced-colors: active) { forced-color-adjust: none; background: Highlight; color: HighlightText; }';

const AGENT_ACTION_BUTTON_CSS =
  'button[data-agent-action] { background: var(--_lr-agent-action-state-fill); color: var(--lr-button-on-fill, var(--lr-color-text)); cursor: pointer; } ' +
  'button[data-agent-action]:where(:not(:disabled)):hover { background: var(--_lyra-expr); } ' +
  'button[data-agent-action]:where(:not(:disabled)):active { background: var(--_lyra-expr); } ' +
  'button[data-agent-action]:disabled { opacity: var(--lr-disabled-opacity); } ' +
  '@media (forced-colors: active) { ' +
  "button[data-agent-action][aria-pressed='true']:where(:not(:disabled):not([aria-disabled='true'])) { forced-color-adjust: none; background-color: Highlight; color: HighlightText; } " +
  "button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])), button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):hover, button[data-agent-action='brand']:where(:not(:disabled):not([aria-disabled='true'])):active { forced-color-adjust: none; background-color: Highlight; border-color: Highlight; color: HighlightText; } " +
  "button[data-agent-action]:disabled, button[data-agent-action][aria-disabled='true'] { background-color: ButtonFace; border-color: GrayText; color: GrayText; opacity: 1; } }";

const CONTAINER_QUERIES = new Map([
  ['compactContainerQuery', '(inline-size < 20rem)'],
  ['tightContainerQuery', '(inline-size < 22.5rem)'],
  ['mediumContainerQuery', '(inline-size < 30rem)'],
  ['wideContainerQuery', '(inline-size < 40rem)'],
]);

function countNewlines(text) {
  let count = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) count += 1;
  }
  return count;
}

function preserveLines(replacement, sourceSlice) {
  const newlines = countNewlines(sourceSlice);
  const singleLine = replacement.replaceAll(/\r?\n/g, ' ');
  return newlines > 0 ? singleLine + '\n'.repeat(newlines) : singleLine;
}

function evaluateStaticString(node, stringBindings) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'Identifier' && stringBindings.has(node.name)) return stringBindings.get(node.name);
  if (node.type === 'TemplateLiteral') {
    let out = '';
    for (let index = 0; index < node.quasis.length; index += 1) {
      out += node.quasis[index].value?.cooked ?? node.quasis[index].value?.raw ?? '';
      if (index < node.expressions.length) {
        const part = evaluateStaticString(node.expressions[index], stringBindings);
        if (part === null) return null;
        out += part;
      }
    }
    return out;
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const left = evaluateStaticString(node.left, stringBindings);
    const right = evaluateStaticString(node.right, stringBindings);
    return left !== null && right !== null ? left + right : null;
  }
  if (node.type === 'TaggedTemplateExpression' && node.tag?.type === 'Identifier' && node.tag.name === 'css') {
    return evaluateStaticString(node.quasi, stringBindings);
  }
  return null;
}

function splitSelectorList(selector) {
  const parts = [];
  let start = 0;
  let parens = 0;
  let brackets = 0;
  let quote = '';
  for (let index = 0; index < selector.length; index += 1) {
    const ch = selector[index];
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '\'' || ch === '"') quote = ch;
    else if (ch === '(') parens += 1;
    else if (ch === ')') parens = Math.max(0, parens - 1);
    else if (ch === '[') brackets += 1;
    else if (ch === ']') brackets = Math.max(0, brackets - 1);
    else if (ch === ',' && parens === 0 && brackets === 0) {
      const part = selector.slice(start, index).trim();
      if (part) parts.push(part);
      start = index + 1;
    }
  }
  const tail = selector.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function appendSelectorSuffix(selector, suffix) {
  return splitSelectorList(selector)
    .map((part) => (/^:host$/i.test(part)
      ? `:host(${suffix})`
      : /^:host\((.+)\)$/i.test(part)
        ? `:host(${part.slice(6, -1).trim()}${suffix})`
        : `${part}${suffix}`))
    .join(', ');
}

function expandForcedColorsPart(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  return `@media (forced-colors: active) { ${trimmed} { forced-color-adjust: none; background-color: Highlight; color: HighlightText; } }`;
}

function expandForcedColorsHoverOutline(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  const hovered = appendSelectorSuffix(trimmed, ':hover:not(:focus-visible)');
  return `@media (forced-colors: active) { ${hovered} { outline: var(--lr-border-width-thin) solid Highlight; outline-offset: calc(-1 * var(--lr-border-width-thin)); } }`;
}

function expandForcedColorsInteractiveOutline(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  const hovered = appendSelectorSuffix(trimmed, ':hover:not(:focus-visible)');
  const active = appendSelectorSuffix(trimmed, ':active:not(:focus-visible)');
  return (
    `@media (forced-colors: active) { ` +
    `${hovered} { outline: var(--lr-border-width-thin) solid Highlight; outline-offset: calc(-1 * var(--lr-border-width-thin)); } ` +
    `${active} { outline: var(--lr-border-width-medium) double Highlight; outline-offset: calc(-1 * var(--lr-border-width-medium)); } }`
  );
}

function expandForcedColorsInsetFocus(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  const focused = appendSelectorSuffix(trimmed, ':focus-visible');
  return `@media (forced-colors: active) { ${focused} { outline-color: HighlightText; } }`;
}

function expandForcedColorsDivider(rest, engaged) {
  const parts = [];
  if (rest && rest.trim()) parts.push(`${rest.trim()} { background-color: CanvasText; }`);
  if (engaged && engaged.trim()) parts.push(`${engaged.trim()} { forced-color-adjust: none; background-color: Highlight; }`);
  return parts.length > 0 ? `@media (forced-colors: active) { ${parts.join(' ')} }` : '';
}

function expandIconActionStyles(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  const enabled = `${trimmed}:where(:not(:disabled):not([aria-disabled='true']))`;
  return (
    `${trimmed} { background: var(--lr-icon-button-bg, transparent); color: var(--lr-icon-button-color, inherit); cursor: pointer; } ` +
    `${enabled}:hover { ${ICON_ACTION_HOVER_CSS} } ` +
    `${enabled}:active { ${ICON_ACTION_ACTIVE_CSS} } ` +
    `${trimmed}:disabled, ${trimmed}[aria-disabled='true'] { opacity: var(--lr-disabled-opacity); }`
  );
}

function expandOutlinedIconActionStyles(selector) {
  const parts = splitSelectorList(selector);
  if (parts.length === 0) return '';
  const enabledHover = parts.map((part) => `${part}:where(:not(:disabled):not([aria-disabled='true'])):hover`).join(', ');
  const enabledActive = parts.map((part) => `${part}:where(:not(:disabled):not([aria-disabled='true'])):active`).join(', ');
  const disabled = parts.map((part) => `${part}:disabled, ${part}[aria-disabled='true']`).join(', ');
  return (
    `${parts.join(', ')} { background: var(--lr-icon-button-bg, var(--lr-color-surface)); color: var(--lr-icon-button-color, var(--lr-color-text)); cursor: pointer; } ` +
    `${enabledHover} { ${ICON_ACTION_HOVER_CSS} } ` +
    `${enabledActive} { ${ICON_ACTION_ACTIVE_CSS} } ` +
    `${disabled} { opacity: var(--lr-disabled-opacity); }`
  );
}

function expandOutlinedActionStyles(selector) {
  const trimmed = selector.trim();
  if (!trimmed) return '';
  const enabled = `${trimmed}:where(:not(:disabled):not([aria-disabled='true']))`;
  return (
    `${trimmed} { background: var(--lr-color-surface); color: var(--lr-color-text); cursor: pointer; } ` +
    `${enabled}:hover { background: var(--_lyra-expr); } ` +
    `${enabled}:active { background: var(--_lyra-expr); } ` +
    `${trimmed}:disabled, ${trimmed}[aria-disabled='true'] { opacity: var(--lr-disabled-opacity); } ` +
    `@media (forced-colors: active) { ${enabled}:hover { forced-color-adjust: none; background: Highlight; color: HighlightText; border-color: Highlight; } ` +
    `${enabled}:active { forced-color-adjust: none; background: Highlight; color: HighlightText; border-color: HighlightText; } ` +
    `${trimmed}:disabled, ${trimmed}[aria-disabled='true'] { background: Canvas; color: GrayText; border-color: GrayText; opacity: 1; } }`
  );
}

function expandSharedHelperNode(expr, bindings) {
  if (expr.type === 'Identifier') {
    const name = expr.name;
    if (name === 'forcedColorsSelected') return FORCED_COLORS_SELECTED_CSS;
    if (name === 'forcedColorsDataFill') return FORCED_COLORS_DATA_FILL_CSS;
    if (name === 'iconActionHover') return ICON_ACTION_HOVER_CSS;
    if (name === 'iconActionActive') return ICON_ACTION_ACTIVE_CSS;
    if (name === 'agentActionButtonStyles') return AGENT_ACTION_BUTTON_CSS;
    return null;
  }
  if (expr.type === 'CallExpression' && expr.callee?.type === 'Identifier') {
    const callee = expr.callee.name;
    if (callee === 'forcedColorsPart') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandForcedColorsPart(selector);
    }
    if (callee === 'forcedColorsHoverOutline') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandForcedColorsHoverOutline(selector);
    }
    if (callee === 'forcedColorsInteractiveOutline') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandForcedColorsInteractiveOutline(selector);
    }
    if (callee === 'forcedColorsInsetFocus') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandForcedColorsInsetFocus(selector);
    }
    if (callee === 'forcedColorsDivider') {
      const rest = evaluateStaticString(expr.arguments[0], bindings.strings) ?? '';
      const engaged = evaluateStaticString(expr.arguments[1], bindings.strings) ?? '';
      return expandForcedColorsDivider(rest, engaged);
    }
    if (callee === 'iconActionStyles') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandIconActionStyles(selector);
    }
    if (callee === 'outlinedIconActionStyles') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandOutlinedIconActionStyles(selector);
    }
    if (callee === 'outlinedActionStyles') {
      const selector = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (selector !== null) return expandOutlinedActionStyles(selector);
    }
    if (callee === 'unsafeCSS') {
      const raw = evaluateStaticString(expr.arguments[0], bindings.strings);
      if (raw !== null) return raw;
    }
  }
  return null;
}

function isValuePosition(precedingCss) {
  const trimmed = precedingCss.trimEnd();
  if (!trimmed) return false;
  const last = trimmed[trimmed.length - 1];
  if (last === ':' || last === ',' || last === '(') return true;
  const lastTerminator = Math.max(trimmed.lastIndexOf(';'), trimmed.lastIndexOf('{'), trimmed.lastIndexOf('}'));
  const tail = trimmed.slice(lastTerminator + 1);
  // Check for a declaration colon that is not a pseudo-class selector before '{'.
  return /^\s*--?[\w-]+\s*:/.test(tail) || /^\s*[a-z-]+\s*:/.test(tail);
}

function expandInterpolation(expr, precedingCss, bindings) {
  const shared = expandSharedHelperNode(expr, bindings);
  if (shared !== null) return shared;
  if (expr.type === 'Identifier') {
    const name = expr.name;
    if (CONTAINER_QUERIES.has(name)) return CONTAINER_QUERIES.get(name);
    if (bindings.css.has(name)) {
      bindings.usedCss.add(name);
      return bindings.css.get(name);
    }
    if (bindings.strings.has(name)) return bindings.strings.get(name);
  }
  if (isValuePosition(precedingCss)) return 'var(--_lyra-expr)';
  return '/* _lyra_expr */';
}

function expandCssTemplate(quasi, source, bindings) {
  let out = '';
  for (let index = 0; index < quasi.quasis.length; index += 1) {
    out += quasi.quasis[index].value?.cooked ?? quasi.quasis[index].value?.raw ?? '';
    if (index < quasi.expressions.length) {
      const expr = quasi.expressions[index];
      const replacement = expandInterpolation(expr, out, bindings);
      const rawExpr = source.slice(expr.start, expr.end);
      out += preserveLines(replacement, rawExpr);
    }
  }
  return out;
}

/**
 * Extract expanded CSS segments from a Lit `*.styles.ts` (or `.ts`) module, preserving
 * 1-based line offsets into the original source file.
 */
function extractStylesheetSegments(source, filename = 'styles.ts') {
  const program = parseProgram(filename, source);
  const bindings = { strings: new Map(), css: new Map(), usedCss: new Set() };

  // First pass: collect top-level local const string and css bindings for static expansion.
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
    for (const declarator of declaration.declarations) {
      if (declarator.id?.type !== 'Identifier' || !declarator.init) continue;
      const str = evaluateStaticString(declarator.init, bindings.strings);
      if (str !== null && declarator.init.type !== 'TaggedTemplateExpression') {
        bindings.strings.set(declarator.id.name, str);
      }
    }
  }

  const localCssTemplates = new WeakSet();
  for (const statement of program.body) {
    if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') continue;
    for (const declarator of statement.declarations) {
      if (declarator.id?.type !== 'Identifier') continue;
      const init = declarator.init;
      if (init?.type === 'TaggedTemplateExpression' && init.tag?.type === 'Identifier' && init.tag.name === 'css') {
        bindings.css.set(declarator.id.name, expandCssTemplate(init.quasi, source, bindings));
        localCssTemplates.add(init);
      }
    }
  }

  const rawTemplates = [];
  visitAst(program, (node) => {
    if (node.type === 'TaggedTemplateExpression' && node.tag?.type === 'Identifier' && node.tag.name === 'css') {
      rawTemplates.push(node);
    }
  });

  // Keep only outermost css`...` templates (not nested inside another css`...` interpolation)
  // and skip local css bindings that were already inlined into an exported template.
  const segments = [];
  for (const template of rawTemplates) {
    const isNested = rawTemplates.some(
      (outer) => outer !== template && outer.start <= template.start && template.end <= outer.end,
    );
    if (isNested) continue;
    if (localCssTemplates.has(template)) {
      const bindingName = [...bindings.css.keys()].find((name) => {
        const statement = program.body.find(
          (node) =>
            node.type === 'VariableDeclaration' &&
            node.declarations.some((decl) => decl.id?.name === name && decl.init === template),
        );
        return Boolean(statement);
      });
      if (bindingName && bindings.usedCss.has(bindingName)) continue;
    }
    const lineOffset = lineAtOffset(source, template.quasi.start) - 1;
    segments.push({
      cssText: expandCssTemplate(template.quasi, source, bindings),
      lineOffset,
    });
  }

  // Also expand standalone shared style helpers placed directly inside `export const styles = [...]`.
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const declarator of declaration.declarations) {
      if (declarator.init?.type !== 'ArrayExpression') continue;
      for (const element of declarator.init.elements) {
        if (!element) continue;
        const expanded = expandSharedHelperNode(element, bindings);
        if (expanded) {
          segments.push({ cssText: expanded, lineOffset: lineAtOffset(source, element.start) - 1 });
        }
      }
    }
  }

  return segments;
}

/** Lexicographic specificity comparator: returns -1, 0, or 1. */
export function compareSpecificity(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
  }
  return 0;
}

/** Format a `[a, b, c]` specificity tuple as `'(a,b,c)'`. */
export function formatSpecificity(spec) {
  return `(${spec[0]},${spec[1]},${spec[2]})`;
}

function addSpecificity(target, delta) {
  target[0] += delta[0];
  target[1] += delta[1];
  target[2] += delta[2];
}

function maxSpecificityOfList(selectorListNode) {
  let max = [0, 0, 0];
  if (!selectorListNode?.children) return max;
  selectorListNode.children.forEach((child) => {
    const spec = computeNodeSpecificity(child);
    if (compareSpecificity(spec, max) > 0) max = spec;
  });
  return max;
}

function parseSelectorListFallback(rawText) {
  try {
    return csstree.parse(rawText, { context: 'selectorList' });
  } catch {
    return null;
  }
}

function computeArgumentMaxSpecificity(children) {
  if (!children) return [0, 0, 0];
  let max = [0, 0, 0];
  children.forEach((child) => {
    let candidate = [0, 0, 0];
    if (child.type === 'SelectorList') {
      candidate = maxSpecificityOfList(child);
    } else if (child.type === 'Selector') {
      candidate = computeNodeSpecificity(child);
    } else if (child.type === 'Raw') {
      const reparsed = parseSelectorListFallback(child.value);
      if (reparsed) candidate = maxSpecificityOfList(reparsed);
    }
    if (compareSpecificity(candidate, max) > 0) max = candidate;
  });
  return max;
}

function computeNodeSpecificity(node) {
  if (!node) return [0, 0, 0];
  if (node.type === 'SelectorList') return maxSpecificityOfList(node);
  const total = [0, 0, 0];
  if (node.type === 'Selector') {
    node.children?.forEach((child) => addSpecificity(total, computeNodeSpecificity(child)));
    return total;
  }
  switch (node.type) {
    case 'IdSelector':
      return [1, 0, 0];
    case 'ClassSelector':
    case 'AttributeSelector':
      return [0, 1, 0];
    case 'TypeSelector':
      return node.name === '*' || node.name.endsWith('|*') ? [0, 0, 0] : [0, 0, 1];
    case 'PseudoElementSelector': {
      const name = node.name.toLowerCase();
      if (name === 'slotted' && node.children) {
        const inner = computeArgumentMaxSpecificity(node.children);
        return [inner[0], inner[1], inner[2] + 1];
      }
      return [0, 0, 1];
    }
    case 'PseudoClassSelector': {
      const name = node.name.toLowerCase();
      if (name === 'where') return [0, 0, 0];
      if (name === 'is' || name === 'not' || name === 'has' || name === 'matches' || name === '-webkit-any' || name === '-moz-any') {
        return computeArgumentMaxSpecificity(node.children);
      }
      if (name === 'host' || name === 'host-context') {
        const inner = node.children ? computeArgumentMaxSpecificity(node.children) : [0, 0, 0];
        return [inner[0], inner[1] + 1, inner[2]];
      }
      if (name === 'nth-child' || name === 'nth-last-child') {
        let extra = [0, 0, 0];
        node.children?.forEach((child) => {
          if (child.type === 'Nth' && child.selector) {
            const selectorSpec = maxSpecificityOfList(child.selector);
            if (compareSpecificity(selectorSpec, extra) > 0) extra = selectorSpec;
          }
        });
        return [extra[0], extra[1] + 1, extra[2]];
      }
      return [0, 1, 0];
    }
    default:
      return [0, 0, 0];
  }
}

/**
 * Compute CSS Selectors Level 4 specificity `[a, b, c]` for a selector string or css-tree AST node.
 */
export function computeSelectorSpecificity(selector) {
  if (typeof selector === 'string') {
    const trimmed = selector.trim();
    if (!trimmed) return [0, 0, 0];
    const parsed = csstree.parse(trimmed, { context: 'selectorList' });
    return maxSpecificityOfList(parsed);
  }
  return computeNodeSpecificity(selector);
}

const FORCED_COLORS_MEDIA_RE = /\(\s*forced-colors\s*:\s*active\s*\)/i;

function isForcedColorsMedia(mediaQueries) {
  return mediaQueries.some((query) => FORCED_COLORS_MEDIA_RE.test(query));
}

function combineNestedSelectors(parentSelectors, childText) {
  const result = [];
  for (const parent of parentSelectors) {
    const combined = childText.includes('&') ? childText.replaceAll('&', parent) : `${parent} ${childText}`;
    result.push(combined);
  }
  return result;
}

function parseSingleSelector(selectorText) {
  try {
    const list = csstree.parse(selectorText, { context: 'selectorList' });
    return list.children?.first ?? null;
  } catch {
    return null;
  }
}

/**
 * Parse raw CSS text into a flat list of rule records preserving selector ASTs, specificity,
 * declarations, enclosing `@media` queries, source order, and 1-based line numbers.
 */
export function parseCssRules(cssText, { lineOffset = 0, startOrder = 0 } = {}) {
  const ast = csstree.parse(cssText, {
    positions: true,
    parseAtrulePrelude: false,
    parseRulePrelude: true,
    parseValue: false,
  });

  const rules = [];
  let order = startOrder;

  function emitRule(selectorRecords, declarations, mediaQueries, line) {
    if (declarations.length === 0 || selectorRecords.length === 0) return;
    const inForcedColors = isForcedColorsMedia(mediaQueries);
    for (const record of selectorRecords) {
      rules.push({
        selector: record.selector,
        selectorAst: record.selectorAst,
        specificity: record.specificity,
        declarations,
        mediaQueries: [...mediaQueries],
        inForcedColors,
        line,
        order,
      });
      order += 1;
    }
  }

  function extractSelectorRecords(prelude, parentSelectors) {
    if (!prelude) return [];
    const rawSelectors = [];
    if (prelude.type === 'SelectorList') {
      prelude.children.forEach((selectorNode) => {
        rawSelectors.push({ text: csstree.generate(selectorNode), ast: selectorNode });
      });
    } else if (prelude.type === 'Raw') {
      const reparsed = parseSelectorListFallback(prelude.value);
      if (reparsed) {
        reparsed.children.forEach((selectorNode) => {
          rawSelectors.push({ text: csstree.generate(selectorNode), ast: selectorNode });
        });
      }
    }

    if (parentSelectors.length === 0) {
      return rawSelectors.map(({ text, ast: selectorAst }) => ({
        selector: text,
        selectorAst,
        specificity: computeNodeSpecificity(selectorAst),
      }));
    }

    const combinedRecords = [];
    for (const { text } of rawSelectors) {
      for (const combined of combineNestedSelectors(parentSelectors, text)) {
        const selectorAst = parseSingleSelector(combined);
        if (!selectorAst) continue;
        combinedRecords.push({
          selector: csstree.generate(selectorAst),
          selectorAst,
          specificity: computeNodeSpecificity(selectorAst),
        });
      }
    }
    return combinedRecords;
  }

  function walkBlock(children, parentSelectors, mediaQueries, parentLine) {
    if (!children) return;
    const directDeclarations = [];
    const nestedItems = [];

    children.forEach((node) => {
      if (node.type === 'Declaration') {
        directDeclarations.push({
          property: node.property.toLowerCase(),
          value: (node.value?.type === 'Raw' ? node.value.value : csstree.generate(node.value)).trim(),
          important: Boolean(node.important),
          line: (node.loc?.start?.line ?? parentLine) + lineOffset,
        });
      } else if (node.type === 'Rule' || node.type === 'Atrule') {
        nestedItems.push(node);
      }
    });

    if (directDeclarations.length > 0 && parentSelectors.length > 0) {
      emitRule(parentSelectors, directDeclarations, mediaQueries, parentLine + lineOffset);
    }

    for (const node of nestedItems) {
      const nodeLine = node.loc?.start?.line ?? parentLine;
      if (node.type === 'Rule') {
        const parentTexts = parentSelectors.map((entry) => entry.selector);
        const selectorRecords = extractSelectorRecords(node.prelude, parentTexts);
        walkBlock(node.block?.children, selectorRecords, mediaQueries, nodeLine);
      } else if (node.type === 'Atrule') {
        const name = node.name.toLowerCase();
        if (name === 'keyframes' || name === '-webkit-keyframes' || name === 'font-face' || name === 'property') {
          continue;
        }
        const preludeText = node.prelude
          ? (node.prelude.type === 'Raw' ? node.prelude.value : csstree.generate(node.prelude)).trim()
          : '';
        const nextMedia = name === 'media' ? [...mediaQueries, preludeText] : mediaQueries;
        walkBlock(node.block?.children, parentSelectors, nextMedia, nodeLine);
      }
    }
  }

  walkBlock(ast.children, [], [], 1);
  return rules;
}

/** Parse a Lit `*.styles.ts` file into expanded CSS text and flattened AST rule records. */
export function parseStylesheetFile(source, filename = 'styles.ts') {
  const segments = extractStylesheetSegments(source, filename);
  const rules = [];
  for (const segment of segments) {
    const parsed = parseCssRules(segment.cssText, {
      lineOffset: segment.lineOffset,
      startOrder: rules.length,
    });
    rules.push(...parsed);
  }
  return {
    cssText: segments.map((segment) => segment.cssText).join('\n'),
    segments,
    rules,
  };
}
