import { expect } from '@open-wc/testing';
import { forcedColorsPart } from './forced-colors.styles.js';

const outlined = (selector: string): string[] => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(forcedColorsPart(selector).cssText);
  return [...(sheet.cssRules[0] as CSSMediaRule).cssRules]
    .filter((rule): rule is CSSStyleRule => 'selectorText' in rule && rule.cssText.includes('outline'))
    .map((rule) => rule.selectorText.replace(/'/g, '"'));
};

it('guards selectors whose quoted attribute values hold brackets, commas or escaped quotes', () => {
  expect(outlined(String.raw`[title="a\",)b"][part~="x"], .y`)).to.have.length(1);
  expect(outlined(String.raw`[title="a\",)b"][part~="x"], .y`)[0]).to.match(/:not\(:focus-visible\), \.y:not\(:focus-visible\)$/);
  const host = outlined(String.raw`:host([title="a\")b"])`)[0]!;
  expect(host.startsWith(':host(')).to.equal(true);
  expect(host.endsWith(':not(:focus-visible))')).to.equal(true);
});

it('does not guard a host selector twice and still guards one with a descendant', () => {
  expect(outlined(':host([selected]:not(:focus-visible))')).to.deep.equal([':host([selected]:not(:focus-visible))']);
  expect(outlined(':host([selected]) .row')).to.deep.equal([':host([selected]) .row:not(:focus-visible)']);
});

it('emits no outline rule for an empty selector list entry', () => {
  expect(forcedColorsPart(':host()').cssText).to.include(':host(:not(:focus-visible))');
  expect(forcedColorsPart('').cssText).to.not.include('outline');
  expect(forcedColorsPart(':host((.open)').cssText).to.include(':host((.open):not(:focus-visible)');
  expect(forcedColorsPart(':host(.open').cssText).to.include(':host(.open:not(:focus-visible)');
});
