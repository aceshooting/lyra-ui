import { expect } from '@open-wc/testing';
import { applyMarkdownEdit, formatMarkdown, parseMarkdownEditorActions, type LyraMarkdownEditorAction } from './markdown-editor-format.js';

function run(value: string, start: number, end: number, action: LyraMarkdownEditorAction): { value: string; selection: string } {
  const edit = formatMarkdown(value, start, end, action);
  const next = applyMarkdownEdit(value, edit);
  return { value: next, selection: next.slice(edit.selectionStart, edit.selectionEnd) };
}

describe('markdown editor formatting', () => {
  it('wraps and unwraps inline emphasis', () => {
    expect(run('make it bold', 8, 12, 'bold')).to.deep.equal({ value: 'make it **bold**', selection: 'bold' });
    expect(run('make it **bold**', 10, 14, 'bold')).to.deep.equal({ value: 'make it bold', selection: 'bold' });
    expect(run('make it **bold**', 8, 16, 'bold')).to.deep.equal({ value: 'make it bold', selection: 'bold' });
    expect(run('word', 0, 4, 'italic').value).to.equal('_word_');
  });

  it('keeps selected surrounding whitespace outside the markers', () => {
    expect(run('a  b  c', 1, 5, 'bold').value).to.equal('a  **b**  c');
  });

  it('inserts an empty marker pair with the caret inside', () => {
    const edit = formatMarkdown('ab', 1, 1, 'bold');
    expect(applyMarkdownEdit('ab', edit)).to.equal('a****b');
    expect([edit.selectionStart, edit.selectionEnd]).to.deep.equal([3, 3]);
  });

  it('formats inline code with a longer fence around backticks and fences multi-line code', () => {
    expect(run('x', 0, 1, 'code').value).to.equal('`x`');
    expect(run('a`b', 0, 3, 'code').value).to.equal('``a`b``');
    expect(run('`a', 0, 2, 'code').value).to.equal('`` `a ``');
    expect(run('pre\none\ntwo', 4, 11, 'code')).to.deep.equal({ value: 'pre\n```\none\ntwo\n```', selection: 'one\ntwo' });
  });

  it('builds links around text or a URL', () => {
    expect(run('docs', 0, 4, 'link')).to.deep.equal({ value: '[docs](https://)', selection: 'https://' });
    const url = formatMarkdown('https://example.com', 0, 19, 'link');
    expect(applyMarkdownEdit('https://example.com', url)).to.equal('[](https://example.com)');
    expect(url.selectionStart).to.equal(1);
    expect(run('', 0, 0, 'link').value).to.equal('[](https://)');
  });

  it('keeps spaces and line breaks around a selected URL and puts the caret in the label', () => {
    const source = 'see https://example.com\nnext';
    const edit = formatMarkdown(source, 3, source.indexOf('next'), 'link');
    expect(applyMarkdownEdit(source, edit)).to.equal('see [](https://example.com)\nnext');
    expect([edit.selectionStart, edit.selectionEnd]).to.deep.equal([5, 5]);
  });

  it('uses one marker per outer item when only some lines are already list items', () => {
    const source = '* one\n  - nested\n2) two\nthree';
    expect(run(source, 0, source.length, 'bulleted-list').value).to.equal('- one\n  - nested\n- two\n- three');
    expect(run(source, 0, source.length, 'numbered-list').value).to.equal('1. one\n  - nested\n2. two\n3. three');
  });

  it('toggles line prefixes over every touched line', () => {
    expect(run('one\ntwo', 0, 7, 'bulleted-list').value).to.equal('- one\n- two');
    expect(run('- one\n- two', 0, 11, 'bulleted-list').value).to.equal('one\ntwo');
    expect(run('one\n\ntwo', 0, 8, 'numbered-list').value).to.equal('1. one\n\n2. two');
    expect(run('- one\n- two', 0, 11, 'numbered-list').value).to.equal('1. one\n2. two');
    expect(run('one', 1, 1, 'quote').value).to.equal('> one');
    expect(run('> one', 3, 3, 'quote').value).to.equal('one');
  });

  it('replaces an existing heading marker and toggles its own', () => {
    expect(run('Title', 0, 0, 'heading').value).to.equal('## Title');
    expect(run('# Title', 0, 0, 'heading').value).to.equal('Title');
    expect(run('a\nTitle\nb', 3, 3, 'heading').value).to.equal('a\n## Title\nb');
  });

  it('does not include the line after a selection ending at a line start', () => {
    expect(run('one\ntwo', 0, 4, 'quote').value).to.equal('> one\ntwo');
  });

  it('clamps out-of-range and reversed selections', () => {
    expect(run('abc', 9, -3, 'bold').value).to.equal('**abc**');
    expect(run('abc', Number.NaN, Number.NaN, 'italic').value).to.equal('abc__');
  });

  it('toggles code off when the selection includes its own backtick fence', () => {
    expect(run('`x`', 0, 3, 'code')).to.deep.equal({ value: 'x', selection: 'x' });
    expect(run('`` a`b ``', 0, 9, 'code')).to.deep.equal({ value: 'a`b', selection: 'a`b' });
  });

  it('leaves nested list items intact when toggling the outer list', () => {
    expect(run('- a\n  - b\n- c', 0, 13, 'bulleted-list').value).to.equal('a\n  - b\nc');
    expect(run('a\n  - b\nc', 0, 9, 'bulleted-list').value).to.equal('- a\n  - b\n- c');
    expect(run('1. a\n   1. b\n2. c', 0, 17, 'numbered-list').value).to.equal('a\n   1. b\nc');
  });

  it('continues the quote marker over blank lines inside the selection', () => {
    expect(run('one\n\ntwo', 0, 8, 'quote').value).to.equal('> one\n>\n> two');
    expect(run('> one\n>\n> two', 0, 13, 'quote').value).to.equal('one\n\ntwo');
  });

  it('keeps leading and trailing whitespace outside a link', () => {
    expect(run('a docs b', 1, 7, 'link')).to.deep.equal({ value: 'a [docs](https://) b', selection: 'https://' });
  });

  it('formats a selection of a million lines', () => {
    const value = 'a\n'.repeat(1_000_000);
    const edit = formatMarkdown(value, 0, value.length, 'quote');
    expect([edit.from, edit.to, edit.text.length]).to.deep.equal([0, value.length - 1, 3_999_999]);
    expect(formatMarkdown(value, 0, value.length, 'bulleted-list').text.startsWith('- a\n- a\n')).to.equal(true);
  });

  it('formats an empty first line without touching the next one', () => {
    expect(formatMarkdown('\ntext', 0, 0, 'quote')).to.include({ from: 0, to: 0 });
    expect(run('\ntext', 0, 0, 'quote').value).to.equal('> \ntext');
  });

  it('removes the code marks it put around content with backticks', () => {
    for (const source of ['a`b', '`a', 'a``b`', '`']) {
      const wrapped = formatMarkdown(source, 0, source.length, 'code');
      const value = applyMarkdownEdit(source, wrapped);
      expect(run(value, wrapped.selectionStart, wrapped.selectionEnd, 'code'), source).to.deep.equal({ value: source, selection: source });
    }
  });

  it('parses the action list', () => {
    expect(parseMarkdownEditorActions(' bold  nope bold link ')).to.deep.equal(['bold', 'link']);
    expect(parseMarkdownEditorActions(null)).to.deep.equal([]);
  });
});
