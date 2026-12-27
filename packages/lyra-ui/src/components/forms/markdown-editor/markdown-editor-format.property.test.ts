import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  MARKDOWN_EDITOR_ACTIONS,
  applyMarkdownEdit,
  formatMarkdown,
  parseMarkdownEditorActions,
} from './markdown-editor-format.js';

const action = fc.constantFrom(...MARKDOWN_EDITOR_ACTIONS);
const text = fc.string({ unit: fc.constantFrom('a', 'b', ' ', '\n', '*', '_', '`', '#', '>', '-', '1', '.'), maxLength: 40 });

it('always produces an in-bounds edit whose selection lies inside the result', async () => {
  await fc.assert(fc.property(text, fc.integer({ min: -5, max: 50 }), fc.integer({ min: -5, max: 50 }), action, (value, a, b, kind) => {
    const edit = formatMarkdown(value, a, b, kind);
    expect(edit.from).to.be.within(0, value.length);
    expect(edit.to).to.be.within(edit.from, value.length);
    const next = applyMarkdownEdit(value, edit);
    expect(edit.selectionStart).to.be.within(0, next.length);
    expect(edit.selectionEnd).to.be.within(edit.selectionStart, next.length);
  }), propertyRuns());
});

it('leaves text outside the edited range untouched', async () => {
  await fc.assert(fc.property(text, fc.nat(40), fc.nat(40), action, (value, a, b, kind) => {
    const edit = formatMarkdown(value, a, b, kind);
    const next = applyMarkdownEdit(value, edit);
    expect(next.startsWith(value.slice(0, edit.from))).to.equal(true);
    expect(next.endsWith(value.slice(edit.to))).to.equal(true);
  }), propertyRuns());
});

it('toggles inline markers off again for plain words', async () => {
  const word = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), minLength: 1, maxLength: 8 });
  await fc.assert(fc.property(word, fc.constantFrom('bold' as const, 'italic' as const, 'code' as const), (value, kind) => {
    const once = formatMarkdown(value, 0, value.length, kind);
    const wrapped = applyMarkdownEdit(value, once);
    const twice = formatMarkdown(wrapped, once.selectionStart, once.selectionEnd, kind);
    expect(applyMarkdownEdit(wrapped, twice)).to.equal(value);
  }), propertyRuns());
});

it('parses action lists to known, unique tokens', async () => {
  await fc.assert(fc.property(fc.array(fc.constantFrom(...MARKDOWN_EDITOR_ACTIONS, 'nope', '', 'BOLD')), (tokens) => {
    const parsed = parseMarkdownEditorActions(tokens.join(' '));
    expect(new Set(parsed).size).to.equal(parsed.length);
    for (const token of parsed) expect(MARKDOWN_EDITOR_ACTIONS).to.include(token);
  }), propertyRuns());
});
