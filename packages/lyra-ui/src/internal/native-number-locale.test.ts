import { expect } from '@open-wc/testing';
import { needsLocalizedNumberField } from './native-number-locale.js';

function documentWithLanguage(language: string): Document {
  return { defaultView: { navigator: { language } } } as unknown as Document;
}

describe('needsLocalizedNumberField', () => {
  it('distinguishes South Asian 3,2,2 grouping locales from en-US', () => {
    const usDoc = documentWithLanguage('en-US');
    expect(needsLocalizedNumberField('en-IN', usDoc)).to.equal(true);
    expect(needsLocalizedNumberField('hi-IN', usDoc)).to.equal(true);
    expect(needsLocalizedNumberField('en-IN', undefined)).to.equal(true);
  });

  it('keeps matching Western 3,3 grouping locales native', () => {
    const usDoc = documentWithLanguage('en-US');
    expect(needsLocalizedNumberField('en-US', usDoc)).to.equal(false);
    expect(needsLocalizedNumberField('en-GB', usDoc)).to.equal(false);
    const inDoc = documentWithLanguage('en-IN');
    expect(needsLocalizedNumberField('en-IN', inDoc)).to.equal(false);
  });

  it('detects decimal separator and numbering system differences', () => {
    const usDoc = documentWithLanguage('en-US');
    expect(needsLocalizedNumberField('de-DE', usDoc)).to.equal(true);
    expect(needsLocalizedNumberField('fr-FR', usDoc)).to.equal(true);
    expect(needsLocalizedNumberField('ar-EG', usDoc)).to.equal(true);
  });
});
