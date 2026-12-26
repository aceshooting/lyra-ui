import { expect } from '@open-wc/testing';
import { loadShikiLanguage } from './full.js';
import { GREYCAT_LANGUAGE } from './greycat-language.js';
import type { ShikiHighlighter, ShikiLanguageInput } from './core.js';

it('loads a normalized bundled language without a custom language map', async () => {
  const loaded: unknown[] = [];
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [],
    async loadLanguage(language) { loaded.push(language); },
  };
  expect(await loadShikiLanguage(highlighter, ' .JSON ')).to.equal(true);
  expect(loaded).to.deep.equal(['json']);
});

it('lazy-loads the built-in GreyCat grammar for both gcl and greycat aliases', async () => {
  const loaded: unknown[] = [];
  const loadedNames = new Set<string>();
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [...loadedNames],
    async loadLanguage(language) {
      loaded.push(language);
      loadedNames.add('gcl');
      loadedNames.add('greycat');
    },
  };
  expect(await loadShikiLanguage(highlighter, 'GreyCat')).to.equal(true);
  expect(loaded).to.deep.equal([GREYCAT_LANGUAGE]);
  expect(await loadShikiLanguage(highlighter, 'gcl')).to.equal(true);
  expect(loaded).to.have.lengthOf(1);
});

it('prefers an explicit custom language override over the built-in GreyCat grammar', async () => {
  const loaded: unknown[] = [];
  const override: ShikiLanguageInput = { name: 'gcl', scopeName: 'source.custom-gcl', patterns: [] };
  const highlighter: ShikiHighlighter = {
    codeToHtml: () => '',
    getLoadedLanguages: () => [],
    async loadLanguage(language) { loaded.push(language); },
  };
  expect(await loadShikiLanguage(highlighter, 'gcl', { gcl: override })).to.equal(true);
  expect(loaded).to.deep.equal([override]);
});
