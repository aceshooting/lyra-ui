import { expect, fixture, html } from '@open-wc/testing';
import {
  bindAccessibleTextObserver,
  composedAccessibilityText,
  composedAccessibilityTextResult,
  isHostLayoutRendered,
  releaseAccessibleTextReferences,
} from './accessibility-visibility.js';

describe('accessibility text from hostile input', () => {
  it('treats a host whose rendering cannot be checked as rendered', async () => {
    const host = await fixture<HTMLElement>(html`<div hidden></div>`);
    expect(isHostLayoutRendered(host)).to.equal(false);
    Object.defineProperty(host, 'checkVisibility', { configurable: true, value: () => { throw new Error('unavailable'); } });
    expect(isHostLayoutRendered(host)).to.equal(true);
    Object.defineProperty(host, 'checkVisibility', { configurable: true, value: undefined });
    expect(isHostLayoutRendered(host)).to.equal(true);
  });

  it('skips list entries that are not nodes', async () => {
    const text = await fixture<HTMLElement>(html`<span>Readable</span>`);
    const unreadable = new Proxy({}, { get() { throw new Error('opaque'); } });
    expect(composedAccessibilityText([null, 7, 'text', {}, unreadable, text] as unknown as Node[])).to.equal('Readable');
  });

  it('tells a list of nodes from a form that hides its node type', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><input name="nodeType" value="1"><b>Inside</b></form>`);
    expect(composedAccessibilityText(form)).to.equal(composedAccessibilityText([form]));
    expect(composedAccessibilityText(form)).to.contain('Inside');
    for (const list of [form.childNodes, form.children, form.querySelectorAll('b'), new Set([...form.childNodes])]) {
      expect(composedAccessibilityText(list)).to.contain('Inside');
    }
  });

  it('discovers label targets structurally, within depth and node budgets', () => {
    const host = document.createElement('div');
    host.innerHTML = '<b aria-labelledby="t t">x</b><i id="t">T</i><u aria-labelledby="">y</u><s aria-labelledby="">z</s><svg><slot><a></a></slot></svg>';
    const extra = document.createElement('em');
    (host.querySelector('u') as unknown as { ariaLabelledByElements: Element[] }).ariaLabelledByElements = [extra];
    host.append(extra);
    let deep: Element = host;
    for (let level = 0; level < 300; level += 1) deep = deep.appendChild(document.createElement('div'));
    document.body.append(host);
    const observed: Node[] = [];
    const observer = { observe: (node: Node) => { observed.push(node); }, disconnect() {} } as unknown as MutationObserver;
    const references = { releases: [] as Array<() => void>, changed: () => {} };
    try {
      bindAccessibleTextObserver(observer, host, [], undefined, references);
      expect(observed.length).to.be.greaterThan(0);
      expect(observed.includes(deep)).to.equal(false);
      host.remove();
      host.innerHTML = `<b aria-labelledby="${'n '.repeat(5_000)}">x</b><i>y</i>`;
      observed.length = 0;
      bindAccessibleTextObserver(observer, host, [], undefined, references);
      expect(observed.length).to.equal(1);
    } finally {
      releaseAccessibleTextReferences(references);
      host.remove();
    }
  });

  it('bounds the image lookup of an image map', async () => {
    const root = await fixture<HTMLElement>(html`<div><map name="hostile-map"><area alt="Zone" href="#z"></map><img usemap="#hostile-map" alt=""></div>`);
    const map = root.querySelector('map')!;
    expect(composedAccessibilityTextResult(map, { maxNodes: 1 }).truncated).to.equal(true);
    map.before(...Array.from({ length: 10_001 }, () => document.createElement('i')));
    expect(composedAccessibilityText(map)).to.equal('');
  });
});
