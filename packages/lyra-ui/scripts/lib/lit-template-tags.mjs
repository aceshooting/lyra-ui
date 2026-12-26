import { htmlCommentEnd } from '../html-comments.mjs';
import { lineAtOffset, parseProgram, visitAst } from './ast.mjs';

/** Tagged template function names whose literal content is Lit HTML markup. */
export const MARKUP_TEMPLATE_TAGS = new Set(['html', 'staticHtml']);

const EXPR_PLACEHOLDER_RE = /^__LYRA_EXPR_(\d+)__$/;

/** Extract the simple identifier or property name of a tagged template's tag expression. */
export function templateTagName(tag) {
  if (tag?.type === 'Identifier') return tag.name;
  if (tag?.type === 'MemberExpression' && !tag.computed && tag.property?.type === 'Identifier') {
    return tag.property.name;
  }
  return '';
}

function lineOffsetInMarkup(markup, offset) {
  let lines = 0;
  for (let index = 0; index < offset && index < markup.length; index += 1) {
    if (markup.charCodeAt(index) === 10) lines += 1;
  }
  return lines;
}

/** Join template quasis with indexed placeholder markers for each `${...}` interpolation. */
export function buildTemplateMarkup(quasi) {
  return quasi.quasis
    .map((part, index) => {
      const text = part.value?.cooked ?? part.value?.raw ?? '';
      return index < quasi.quasis.length - 1 ? `${text}__LYRA_EXPR_${index}__` : text;
    })
    .join('');
}

/** Find the closing `>` of an HTML opening tag starting after its tag name, honouring quoted values. */
export function findTagEnd(markup, start) {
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

/**
 * Parse Lit bindings inside an opening tag's attribute region.
 * By default skips event (`@`) and private (`#`) bindings; pass `{ includeEvents: true }` to keep `@` bindings.
 * Pass `{ booleanAsAttribute: true }` to emit `?attr` with `kind: 'attribute'` (for CEM attribute checks).
 */
export function parseTagBindings(
  attributeText,
  { includeEvents = false, booleanAsAttribute = false } = {},
) {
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
    if (prefix === '#') continue;
    if (prefix === '@' && !includeEvents) continue;
    const exprMatch = rawValue ? EXPR_PLACEHOLDER_RE.exec(rawValue.trim()) : null;
    const exprIndex = exprMatch ? Number(exprMatch[1]) : -1;
    if (prefix === '.') {
      bindings.push({ kind: 'property', name: rawName.slice(1), display: rawName, value: rawValue, exprIndex });
    } else if (prefix === '?') {
      bindings.push({
        kind: booleanAsAttribute ? 'attribute' : 'boolean',
        name: rawName.slice(1).toLowerCase(),
        display: rawName,
        value: rawValue,
        exprIndex,
      });
    } else if (prefix === '@') {
      bindings.push({
        kind: 'event',
        name: rawName.slice(1),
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

/**
 * Scan opening HTML tags inside `markup` produced by `buildTemplateMarkup`.
 * Supports optional `resolveDynamicTag(exprIndex)` for `staticHtml` tags like `<${tagVar} ...>`.
 */
export function parseOpeningTags(
  markup,
  baseLine,
  {
    filter,
    includeEvents = false,
    booleanAsAttribute = false,
    resolveDynamicTag,
  } = {},
) {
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

    let name = null;
    let nameEnd = -1;
    const dynamicMatch = resolveDynamicTag
      ? /^__LYRA_EXPR_(\d+)__/.exec(markup.slice(open + 1))
      : null;
    if (dynamicMatch) {
      const resolved = resolveDynamicTag(Number(dynamicMatch[1]));
      if (typeof resolved === 'string' && resolved.length > 0) {
        name = resolved.toLowerCase();
        nameEnd = open + 1 + dynamicMatch[0].length;
      } else {
        index = findTagEnd(markup, open + 1 + dynamicMatch[0].length) + 1;
        continue;
      }
    } else {
      const nameMatch = /^[A-Za-z][A-Za-z0-9._:-]*/.exec(markup.slice(open + 1));
      if (!nameMatch) {
        index = open + 1;
        continue;
      }
      name = nameMatch[0].toLowerCase();
      nameEnd = open + 1 + nameMatch[0].length;
    }

    const end = findTagEnd(markup, nameEnd);
    const line = baseLine + lineOffsetInMarkup(markup, open);
    if (!filter || filter(name)) {
      tags.push({
        tag: name,
        line,
        bindings: parseTagBindings(markup.slice(nameEnd, end), {
          includeEvents,
          booleanAsAttribute,
        }),
      });
    }
    index = end + 1;
  }
  return tags;
}

/**
 * Parse a TypeScript/JavaScript source file and extract opening tags from every `html` / `staticHtml`
 * tagged template expression.
 */
export function extractLitTemplateTags(
  source,
  file = 'component.ts',
  {
    program = parseProgram(file, source),
    filter,
    includeEvents = false,
    booleanAsAttribute = false,
    resolveDynamicTag,
  } = {},
) {
  let templates = 0;
  const tags = [];
  visitAst(program, (node) => {
    if (node.type !== 'TaggedTemplateExpression') return;
    if (!MARKUP_TEMPLATE_TAGS.has(templateTagName(node.tag))) return;
    templates += 1;
    const baseLine = lineAtOffset(source, node.quasi.start ?? 0);
    const markup = buildTemplateMarkup(node.quasi);
    const resolver = resolveDynamicTag
      ? (exprIndex) => resolveDynamicTag(node.quasi.expressions[exprIndex], node)
      : undefined;
    const parsedTags = parseOpeningTags(markup, baseLine, {
      filter,
      includeEvents,
      booleanAsAttribute,
      resolveDynamicTag: resolver,
    });
    for (const entry of parsedTags) {
      tags.push({ ...entry, expressions: node.quasi.expressions, templateNode: node });
    }
  });
  return { templates, tags };
}
