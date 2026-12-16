import { expect } from '@open-wc/testing';
import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { registerLyraLocale, registerLyraLocaleDelta } from './localization.js';
import { resolveLyraStringWithLocale } from './localization-runtime.js';

// Plural forms follow the language a message is written in once lookup leaves the page's language.
const resolve = (locale: string, key: string, count: number): string =>
  resolveLyraStringWithLocale(() => locale, key, undefined, undefined, { count });

describe('plural selection by the language of the resolved message', () => {
  before(() => {
    registerLyraLocale('en', { pluralSourceEnglish: { one: '{count} file', other: '{count} files' } });
    // A partial French catalog: it lacks the key, so the registered English catalog answers.
    registerLyraLocale('fr', { pluralSourceUnrelated: 'Rien' });
    registerLyraLocale('pt', { pluralSourcePortuguese: { one: '{count} ficheiro', other: '{count} ficheiros' } });
    // Private-use tags name no language of their own; each takes the language of its parent chain.
    registerLyraLocaleDelta('x-brand-en', 'en', { pluralSourceBrand: { one: '{count} item', other: '{count} items' } });
    registerLyraLocaleDelta('ru', 'x-brand-en', { pluralSourceRussian: { one: '{count} RU-one', few: '{count} RU-few', other: '{count} RU-other' } });
    registerLyraLocaleDelta('x-page-ru', 'ru', {});
    registerLyraLocaleDelta('pt-PT', 'pt', {});
    registerLyraLocaleDelta('x-pt-pt', 'pt-PT', {});
    registerLyraLocale('x-lone', { pluralSourceLone: { one: '{count} one', other: '{count} other' } });
    registerLyraLocaleDelta('fr-CA', 'x-lone', {});
    for (const locale of ['fr', 'ru', 'ja']) expectLocaleFallback(locale, ['pluralSourceEnglish']);
  });

  it('uses English rules for a registered English catalog reached from fr, ru and ja', () => {
    expect(resolve('fr', 'pluralSourceEnglish', 0)).to.equal('0 files');
    expect(resolve('fr', 'pluralSourceEnglish', 1)).to.equal('1 file');
    expect(resolve('ru', 'pluralSourceEnglish', 21)).to.equal('21 files');
    expect(resolve('ja', 'pluralSourceEnglish', 1)).to.equal('1 file');
  });

  it('keeps the page rules for a catalog in the page language (pt-PT over pt)', () => {
    // CLDR: pt counts 0 as `one`; pt-PT counts only 1 as `one`.
    expect(resolve('pt', 'pluralSourcePortuguese', 0)).to.equal('0 ficheiro');
    expect(resolve('pt-PT', 'pluralSourcePortuguese', 0)).to.equal('0 ficheiros');
    expect(resolve('pt-PT', 'pluralSourcePortuguese', 1)).to.equal('1 ficheiro');
  });

  it('resolves private-use catalogs to real languages before comparing them', () => {
    // English text reached by a private-use page that reads as Russian: 21 is `one` only in Russian.
    expect(resolve('x-page-ru', 'pluralSourceBrand', 21)).to.equal('21 items');
    expect(resolve('ru', 'pluralSourceBrand', 21)).to.equal('21 items');
    expect(resolve('x-page-ru', 'pluralSourceRussian', 21)).to.equal('21 RU-one');
    expect(resolve('x-page-ru', 'pluralSourceRussian', 3)).to.equal('3 RU-few');
    // A private-use page over pt-PT keeps the pt-PT rules for text from `pt`.
    expect(resolve('x-pt-pt', 'pluralSourcePortuguese', 0)).to.equal('0 ficheiros');
  });

  it('compares canonical tags, whatever the spelling', () => {
    for (const tag of [' pt-PT ', 'pt_pt', 'PT-pt']) expect(resolve(tag, 'pluralSourcePortuguese', 0), tag).to.equal('0 ficheiros');
  });

  it('keeps the page rules for a private-use catalog that names no language', () => {
    // French counts 0 as `one`, English does not.
    expect(resolve('fr-CA', 'pluralSourceLone', 0)).to.equal('0 one');
  });

  it('takes English forms on a page of undetermined language', () => {
    expect(resolve('und', 'pluralSourceEnglish', 1)).to.equal('1 file');
    expect(resolve('und', 'pluralSourceEnglish', 0)).to.equal('0 files');
  });
});
