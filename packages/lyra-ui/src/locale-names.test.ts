import { expect } from '@open-wc/testing';
import { localeDefaultRegion, localeEnglishName, localeNativeName } from './locale-names.js';
import { LOCALE_ENDONYMS } from './internal/locale-names.generated.js';

describe('locale-names', () => {
  it('answers fixed native names, English names and default regions for shipped locales', () => {
    expect(localeNativeName('fr-CA')).to.equal('français canadien');
    expect(localeEnglishName('fr-CA')).to.equal('Canadian French');
    expect(localeDefaultRegion('fr-CA')).to.equal('CA');
    expect(localeNativeName('en-GB')).to.equal('British English');
    expect(localeNativeName('id')).to.equal('Indonesia');
    expect(localeDefaultRegion('jv')).to.equal('ID');
    expect(localeDefaultRegion('es-419')).to.equal('419');
  });

  it('reads alias and case spellings as the shipped tag and answers undefined otherwise', () => {
    expect(localeNativeName('FR-ca')).to.equal('français canadien');
    expect(localeEnglishName('pnb')).to.equal(localeEnglishName('lah'));
    expect(localeNativeName('tl')).to.equal(localeNativeName('fil'));
    expect(localeNativeName('xx-not a tag')).to.equal(undefined);
    expect(localeEnglishName('tlh')).to.equal(undefined);
    expect(localeDefaultRegion('__proto__')).to.equal(undefined);
    expect(localeNativeName('')).to.equal(undefined);
  });

  it('every shipped locale has all three answers', () => {
    for (const id of Object.keys(LOCALE_ENDONYMS)) {
      expect(localeEnglishName(id), id).to.be.a('string');
      expect(localeDefaultRegion(id), id).to.be.a('string');
    }
  });

  it('normalizes underscore and padded tags and rejects non-string or overlong inputs', () => {
    expect(localeNativeName('fr_CA')).to.equal('français canadien');
    expect(localeEnglishName('  FR_ca  ')).to.equal('Canadian French');
    expect(localeDefaultRegion('en_GB')).to.equal('GB');
    expect(localeNativeName('pt_BR')).to.equal(localeNativeName('pt-BR'));

    let coerced = 0;
    const hostile = { toString() { coerced += 1; return 'fr-CA'; } };
    for (const invalid of [null, undefined, 42, ['fr-CA'], hostile, '   ', `fr-CA${' '.repeat(251)}`]) {
      expect(localeNativeName(invalid as unknown as string)).to.equal(undefined);
      expect(localeEnglishName(invalid as unknown as string)).to.equal(undefined);
      expect(localeDefaultRegion(invalid as unknown as string)).to.equal(undefined);
    }
    expect(coerced).to.equal(0);
  });
});
