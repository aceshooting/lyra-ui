import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  assignedSlotOf,
  composedContains,
  domParentElement,
  flattenedParentElement,
  ownerView,
  visitAncestorChain,
} from './composed-tree.js';
import '../components/lr-input.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-checkbox.js';
import type { LyraInput } from '../components/forms/input/input.class.js';
import type { LyraCheckboxGroup } from '../components/forms/checkbox-group/checkbox-group.class.js';

describe('composed-tree walkers', () => {
  it('distinguishes the DOM parent chain from the flattened (slot-first) chain', () => {
    const shell = document.body.appendChild(document.createElement('div'));
    try {
      const root = shell.attachShadow({ mode: 'open' });
      const wrapper = root.appendChild(document.createElement('section'));
      const slot = wrapper.appendChild(document.createElement('slot'));
      const child = shell.appendChild(document.createElement('span'));
      const inner = root.appendChild(document.createElement('em'));

      expect(assignedSlotOf(child) === slot).to.equal(true);
      const text = shell.appendChild(document.createTextNode('t'));
      expect(assignedSlotOf(text) === slot, 'a text node reports its slot too').to.equal(true);
      expect(flattenedParentElement(child) === slot).to.equal(true);
      expect(domParentElement(child) === shell).to.equal(true);
      expect(flattenedParentElement(slot) === wrapper).to.equal(true);
      expect(domParentElement(wrapper) === shell, 'a shadow root child continues at its host').to.equal(true);
      expect(flattenedParentElement(inner) === shell).to.equal(true);
      expect(domParentElement(document.documentElement) === null).to.equal(true);
    } finally {
      shell.remove();
    }
  });

  it('stops at a cycle or the common ancestor of a previously visited path', () => {
    const first = document.createElement('div');
    const common = document.createElement('section');
    const second = document.createElement('span');
    const parents = new Map<Element, Element>([[first, common], [common, first], [second, common]]);
    const visited = new Set<Element>();
    const names: string[] = [];
    for (const start of [first, second]) {
      visitAncestorChain(start, element => parents.get(element) ?? null, visited, element => {
        names.push(element.localName);
      });
    }
    expect(names).to.deep.equal(['div', 'section', 'span']);
  });

  it('recognizes shadow roots and slots from another realm by shape', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    try {
      const foreign = frame.contentDocument!;
      const shell = foreign.body.appendChild(foreign.createElement('div'));
      const root = shell.attachShadow({ mode: 'open' });
      const slot = root.appendChild(foreign.createElement('slot'));
      const child = shell.appendChild(foreign.createElement('span'));
      expect(flattenedParentElement(child) === slot).to.equal(true);
      expect(domParentElement(slot) === shell).to.equal(true);
      expect(ownerView(child) === frame.contentWindow).to.equal(true);
    } finally {
      frame.remove();
    }
  });

  it('reports a document without a browsing context, and contains a throwing owner', () => {
    const detached = document.implementation.createHTMLDocument('detached');
    expect(ownerView(detached.body) === null).to.equal(true);
    const hostile = {
      get ownerDocument(): Document {
        throw new Error('discarded');
      },
    } as unknown as Element;
    expect(ownerView(hostile) === undefined).to.equal(true);
    expect(assignedSlotOf(hostile) === null).to.equal(true);
    expect(assignedSlotOf(document.createComment('marker')) === null).to.equal(true);
  });

  it('walks past forms whose controls shadow parentElement, parentNode, assignedSlot, getAttribute, localName and nodeType', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div><form lang="en-GB">
      <input name="parentElement" />
      <input name="parentNode" />
      <input name="assignedSlot" />
      <input name="getAttribute" />
      <input name="localName" />
      <input name="nodeType" />
      <input name="getRootNode" />
      <input name="ownerDocument" />
      <lr-input label="Name" required></lr-input>
    </form></div>`);
    const form = outer.querySelector<HTMLFormElement>('form')!;
    const field = form.querySelector<LyraInput>('lr-input')!;
    await field.updateComplete;

    expect(domParentElement(form) === outer).to.equal(true);
    expect(flattenedParentElement(form) === outer).to.equal(true);
    expect(composedContains(document.body, field)).to.equal(true);
    expect(composedContains(field, form)).to.equal(false);
    expect(ownerView(form) === window).to.equal(true);
    const effectiveLocaleOf = (el: LyraInput): string => (el as unknown as { effectiveLocale: string }).effectiveLocale;
    expect(effectiveLocaleOf(field)).to.equal('en-GB');

    form.setAttribute('lang', 'en-US');
    await waitUntil(() => effectiveLocaleOf(field) === 'en-US', 'live lang updates propagate past shadowed form');

    // focusout whose relatedTarget is the shadowed <form> must neither hang nor throw.
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: form }));
    expect(field.matches(':state(user-invalid)')).to.equal(true);

    // Checkbox group owner resolution also survives a nested shadowed <form>.
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <div>
        <form>
          <input name="parentElement" />
          <input name="getAttribute" />
          <lr-checkbox value="a" checked>A</lr-checkbox>
        </form>
      </div>
    </lr-checkbox-group>`);
    await group.updateComplete;
    expect(group.value).to.deep.equal(['a']);
  });
});
