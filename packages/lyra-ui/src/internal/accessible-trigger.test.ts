import { expect, fixture, html } from '@open-wc/testing';
import { resolveAccessibleTrigger } from './accessible-trigger.js';

describe('resolveAccessibleTrigger early-stop and ancestor-style fast paths', () => {
  it('stops traversal at the first focusable shadow child and avoids ancestor getComputedStyle calls on visible triggers', async () => {
    const tagName = 'test-early-stop-trigger';
    if (!customElements.get(tagName)) {
      customElements.define(tagName, class extends HTMLElement {
        constructor() {
          super();
          const shadow = this.attachShadow({ mode: 'open' });
          shadow.innerHTML =
            '<button id="primary" type="button">Action</button>' +
            '<span class="extra-1">A</span><span class="extra-2">B</span><span class="extra-3">C</span><span class="extra-4">D</span>';
        }
      });
    }
    const wrapper = await fixture<HTMLElement>(html`<section><div><article></article></div></section>`);
    const article = wrapper.querySelector('article')!;
    const trigger = document.createElement(tagName);
    article.append(trigger);
    const primary = trigger.shadowRoot!.querySelector<HTMLButtonElement>('#primary')!;
    const extras = new Set(trigger.shadowRoot!.querySelectorAll('span'));

    const orig = window.getComputedStyle;
    const styled = new Set<Element>();
    window.getComputedStyle = function counted(this: Window, element: Element, pseudo?: string | null) {
      styled.add(element);
      return orig.call(window, element, pseudo);
    } as typeof window.getComputedStyle;

    try {
      const resolved = resolveAccessibleTrigger(trigger);
      expect(resolved.id).to.equal(primary.id);
      for (const extra of extras) {
        expect(styled.has(extra), `trailing sibling ${extra.className} must not be styled after finding primary`).to.equal(false);
      }
      expect(styled.has(article), 'visible trigger skips ancestor getComputedStyle').to.equal(false);
      expect(styled.has(wrapper), 'visible trigger skips outer ancestor getComputedStyle').to.equal(false);
    } finally {
      window.getComputedStyle = orig;
    }
  });

  it('still returns the trigger itself when an ancestor is inert or aria-hidden', async () => {
    const tagName = 'test-hidden-ancestor-trigger';
    if (!customElements.get(tagName)) {
      customElements.define(tagName, class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<button id="inner" type="button">Action</button>';
        }
      });
    }
    const wrapper = await fixture<HTMLElement>(html`<div inert></div>`);
    const trigger = document.createElement(tagName);
    wrapper.append(trigger);
    expect(resolveAccessibleTrigger(trigger) === trigger).to.equal(true);
    wrapper.removeAttribute('inert');
    wrapper.setAttribute('aria-hidden', 'true');
    expect(resolveAccessibleTrigger(trigger) === trigger).to.equal(true);
    wrapper.removeAttribute('aria-hidden');
    expect(resolveAccessibleTrigger(trigger).id).to.equal('inner');
  });
});
