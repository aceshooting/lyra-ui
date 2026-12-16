import { expect } from '@open-wc/testing';
import { getCodeGrammar, registerCodeGrammar, unregisterCodeGrammar, withRegisteredCodeGrammars } from './code-grammar-registry.js';

type Grammar = Parameters<typeof registerCodeGrammar>[1];
const grammar = (name: string): Grammar => ({ name, scopeName: `source.${name}`, patterns: [], repository: {} }) as unknown as Grammar;

it('keeps registered grammars when an element map or a name cannot be read', () => {
  const registered = grammar('probe-registry');
  const own = grammar('probe-own');
  registerCodeGrammar('probe-registry', registered);
  try {
    const names = (map: Record<string, unknown>): string[] => Object.keys(withRegisteredCodeGrammars(map as never)!).sort();
    expect(names({ 'probe-own': own })).to.deep.equal(['probe-own', 'probe-registry']);
    expect(names(new Proxy({ 'probe-own': own }, { ownKeys: () => { throw new Error('unreadable'); } }))).to.deep.equal(['probe-registry']);
    expect(names(new Proxy({ 'probe-bad': own, 'probe-own': own }, { getOwnPropertyDescriptor: (target, key) => {
      if (key === 'probe-bad') throw new Error('unreadable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    } }))).to.deep.equal(['probe-own', 'probe-registry']);

    expect(getCodeGrammar(5 as unknown as string)).to.equal(undefined);
    unregisterCodeGrammar(null as unknown as string);
    expect(getCodeGrammar('probe-registry') !== undefined).to.equal(true);
  } finally { unregisterCodeGrammar('probe-registry'); }
  expect(getCodeGrammar('probe-registry')).to.equal(undefined);
});
