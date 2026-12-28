import { expect, fixture, html } from '@open-wc/testing';
import { safeNodeType } from './safe-dom-read.js';

describe('safeNodeType', () => {
  it('reads the type of a node, also of a form that hides it with a control', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><input name="nodeType" /></form>`);
    expect(typeof form.nodeType).to.equal('object');
    expect(safeNodeType(form)).to.equal(1);
    expect(safeNodeType(document.createTextNode('a'))).to.equal(3);
    expect(safeNodeType(document.createDocumentFragment())).to.equal(11);
  });

  it('answers undefined for lists, fakes and other values', () => {
    const throwing = Object.defineProperty({}, 'nodeType', { get: () => { throw new Error('no'); } });
    for (const value of [[], [document.body], document.body.childNodes, new Set(), { nodeType: 1 }, throwing, null, undefined, 'a', () => 1]) {
      expect(safeNodeType(value)).to.equal(undefined);
    }
  });

  it('runs no code of the value and still knows a node that hides its type', () => {
    const calls: string[] = [];
    const watch = <T extends object>(target: T): T =>
      new Proxy(target, { get: (object, key, receiver) => (calls.push(String(key)), Reflect.get(object, key, receiver)) });
    for (const value of [watch([document.body]), watch({}), watch(document.createElement('div'))]) {
      expect(safeNodeType(value)).to.equal(undefined);
    }
    expect(calls).to.deep.equal([]);
    const hidden = Object.defineProperty(document.createElement('div'), 'nodeType', { value: undefined });
    expect(safeNodeType(hidden)).to.equal(1);
    expect(safeNodeType(Object.setPrototypeOf(document.createElement('div'), Array.prototype))).to.equal(1);
  });
});
