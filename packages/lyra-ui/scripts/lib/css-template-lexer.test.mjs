import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CSS_LEX_NORMAL,
  CSS_LEX_STRING,
  CSS_LEX_URL,
  assertStyleTemplateRewrite,
  collectStyleTemplates,
  createCssChunkLexer,
  isNestedStyleTemplate,
  opensUrlToken,
  parseCssModule,
} from './css-template-lexer.mjs';

test('opensUrlToken matches case-insensitive url( only at token boundaries', () => {
  assert.equal(opensUrlToken('background: url(a.png)', 12, ' '), true);
  assert.equal(opensUrlToken('URL(a.png)', 0, null), true);
  assert.equal(opensUrlToken('my-url(a.png)', 3, null), false);
  assert.equal(opensUrlToken('url(a.png)', 0, 'x'), false);
  assert.equal(opensUrlToken('url(a.png)', 0, ':'), true);
});

test('createCssChunkLexer tracks strings and quoted/unquoted url() across chunks', () => {
  const lexer = createCssChunkLexer({ trackUrlQuotes: true });
  lexer.enterString('"');
  assert.equal(lexer.state, CSS_LEX_STRING);
  assert.equal(lexer.stepActiveContext('a'), true);
  assert.equal(lexer.stepActiveContext('"'), true);
  assert.equal(lexer.state, CSS_LEX_NORMAL);

  lexer.enterUrl('(');
  assert.equal(lexer.state, CSS_LEX_URL);
  assert.equal(lexer.stepActiveContext("'"), true);
  assert.equal(lexer.stepActiveContext(')'), true);
  assert.equal(lexer.state, CSS_LEX_URL, 'closing paren inside quoted URL does not terminate url()');
  assert.equal(lexer.stepActiveContext("'"), true);
  assert.equal(lexer.stepActiveContext(')'), true);
  assert.equal(lexer.state, CSS_LEX_NORMAL);

  const newlineLexer = createCssChunkLexer({ breakStringOnNewline: true, trackUrlQuotes: false });
  newlineLexer.enterString("'");
  newlineLexer.stepActiveContext('\n');
  assert.equal(newlineLexer.state, CSS_LEX_NORMAL);
});

test('collectStyleTemplates, isNestedStyleTemplate, and assertStyleTemplateRewrite verify rewrite invariants', () => {
  const source = "import{css}from'lit';const a=css`.x{${on ? css`.y{color:red}` : ''}}`;";
  const program = parseCssModule(source, 'sample.js');
  const templates = collectStyleTemplates(program);
  assert.equal(templates.length, 2);
  assert.equal(isNestedStyleTemplate(templates[0], templates), false);
  assert.equal(isNestedStyleTemplate(templates[1], templates), true);

  assert.doesNotThrow(() => assertStyleTemplateRewrite(source, source, templates, 'sample.js'));
  assert.throws(
    () => assertStyleTemplateRewrite(source, "import{css}from'lit';const a=css`.x{${changed}}`;", templates, 'sample.js'),
    /count changed|changed/,
  );
});
