import { parseModule, visitAst } from './ast.mjs';

export const CSS_LEX_NORMAL = 0;
export const CSS_LEX_STRING = 1;
export const CSS_LEX_URL = 2;

const STYLE_TAG = 'css';
/** Characters that would make a preceding `url` part of a longer identifier. */
const IDENTIFIER_TAIL = /[A-Za-z0-9_\-\\]/u;

/**
 * True when `source` has a case-insensitive `url(` at `index` that opens a URL token rather than
 * ending some longer identifier. `previousCharacter` covers the start of a template chunk.
 */
export function opensUrlToken(source, index, previousCharacter) {
  if (source.slice(index, index + 4).toLowerCase() !== 'url(') return false;
  const before = index > 0 ? source[index - 1] : previousCharacter;
  return before == null || !IDENTIFIER_TAIL.test(before);
}

/**
 * Shared lexical state tracker for multi-chunk CSS template scanning across `${...}` holes.
 * Manages backslash escapes, string quotes, and `url(...)` state (quoted or unquoted).
 */
export function createCssChunkLexer({
  breakStringOnNewline = false,
  trackUrlQuotes = true,
} = {}) {
  const lexer = {
    state: CSS_LEX_NORMAL,
    quote: '',
    urlQuote: '',
    lastCharacter: null,

    enterString(quoteChar) {
      this.quote = quoteChar;
      this.state = CSS_LEX_STRING;
      this.lastCharacter = quoteChar;
    },

    enterUrl(lastChar = '(') {
      this.urlQuote = '';
      this.state = CSS_LEX_URL;
      this.lastCharacter = lastChar;
    },

    /** Advance one character while in STRING or URL state. Returns true if consumed. */
    stepActiveContext(character) {
      if (this.state === CSS_LEX_STRING) {
        if (character === this.quote || (breakStringOnNewline && character === '\n')) {
          this.state = CSS_LEX_NORMAL;
          this.quote = '';
        }
        this.lastCharacter = character;
        return true;
      }
      if (this.state === CSS_LEX_URL) {
        if (trackUrlQuotes) {
          if (this.urlQuote) {
            if (character === this.urlQuote) this.urlQuote = '';
          } else if (character === '\'' || character === '"') {
            this.urlQuote = character;
          } else if (character === ')') {
            this.state = CSS_LEX_NORMAL;
          }
        } else if (character === ')') {
          this.state = CSS_LEX_NORMAL;
        }
        this.lastCharacter = character;
        return true;
      }
      return false;
    },
  };
  return lexer;
}

/** Collect every `css\`...\`` template literal quasi inside an AST. */
export function collectStyleTemplates(program) {
  const templates = [];
  visitAst(program, (node) => {
    if (
      node.type === 'TaggedTemplateExpression' &&
      node.tag?.type === 'Identifier' &&
      node.tag.name === STYLE_TAG
    ) {
      templates.push(node.quasi);
    }
  });
  return templates;
}

/** True when `template` sits inside an interpolation expression of another `css\`...\`` template. */
export function isNestedStyleTemplate(template, allTemplates) {
  return allTemplates.some(
    (outer) =>
      outer !== template &&
      outer.expressions.some(
        (expression) => expression.start <= template.start && template.end <= expression.end,
      ),
  );
}

/** Parse a JS/TS module for CSS template rewriting, ignoring non-fatal warnings. */
export function parseCssModule(source, filename, ErrorClass = Error) {
  try {
    return parseModule(filename, source, { allowWarnings: true }).program;
  } catch (error) {
    throw new ErrorClass(`${filename}: parse failed: ${error.message}`);
  }
}

/**
 * Verify that rewriting CSS template chunks preserved the exact number of `css\`...\`` templates,
 * their interpolation counts, and every byte of every interpolation expression. Optionally checks
 * cooked quasi strings as well.
 */
export function assertStyleTemplateRewrite(
  source,
  rewrittenCode,
  beforeTemplates,
  filename,
  { expectedCooked, ErrorClass = Error } = {},
) {
  const afterTemplates = collectStyleTemplates(parseCssModule(rewrittenCode, filename, ErrorClass));
  if (afterTemplates.length !== beforeTemplates.length) {
    throw new ErrorClass(
      `${filename}: css template count changed (${beforeTemplates.length} -> ${afterTemplates.length})`,
    );
  }
  for (const [templateIndex, before] of beforeTemplates.entries()) {
    const after = afterTemplates[templateIndex];
    if (before.expressions.length !== after.expressions.length) {
      throw new ErrorClass(
        `${filename}: interpolation count changed in css template ${templateIndex}`,
      );
    }
    for (const [expressionIndex, beforeExpression] of before.expressions.entries()) {
      const afterExpression = after.expressions[expressionIndex];
      if (
        source.slice(beforeExpression.start, beforeExpression.end) !==
        rewrittenCode.slice(afterExpression.start, afterExpression.end)
      ) {
        throw new ErrorClass(
          `${filename}: interpolation ${expressionIndex} of css template ${templateIndex} changed`,
        );
      }
    }
    if (expectedCooked) {
      const actualCooked = after.quasis.map((quasi) => quasi.value.cooked);
      if (JSON.stringify(actualCooked) !== JSON.stringify(expectedCooked[templateIndex])) {
        throw new ErrorClass(
          `${filename}: cooked CSS text changed while encoding template ${templateIndex}`,
        );
      }
    }
  }
}
