import { expect, fixture, html } from '@open-wc/testing';
import './lr-push-to-talk.js';
import './lr-navigation-menu-item.js';

/** Mounts `template` inside a data-lr-motion scope with the global preference sheet adopted. */
async function inScope<T>(scope: string, mount: (wrapper: HTMLElement) => Promise<T>): Promise<T> {
  const response = await fetch(new URL('../preferences.css', import.meta.url));
  const preferences = new CSSStyleSheet();
  preferences.replaceSync(await response.text());
  const previous = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previous, preferences];
  try {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion=${scope}></div>`);
    return await mount(wrapper);
  } finally {
    document.adoptedStyleSheets = previous;
  }
}

it('lr-push-to-talk drops its recording pulse in a reduced-motion scope', async () => {
  const pulse = (scope: string) => inScope(scope, async (wrapper) => {
    const el = document.createElement('lr-push-to-talk');
    wrapper.append(el);
    await el.updateComplete;
    (el as unknown as { _state: string })._state = 'recording';
    el.requestUpdate();
    await el.updateComplete;
    return getComputedStyle(el.shadowRoot!.querySelector('[part="pulse"]')!).animationName;
  });
  expect(await pulse('full'), 'the pulse runs outside the scope').to.not.equal('none');
  expect(await pulse('reduce')).to.equal('none');
});

it('lr-navigation-menu-item drops the panel resize transition in a reduced-motion scope', async () => {
  const transition = (scope: string) => inScope(scope, async (wrapper) => {
    const el = document.createElement('lr-navigation-menu-item');
    el.textContent = 'Products';
    wrapper.append(el);
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    panel.setAttribute('data-layout', 'floating');
    panel.setAttribute('data-morphing', '');
    return getComputedStyle(panel).transitionProperty;
  });
  expect(await transition('full'), 'the resize animates outside the scope').to.contain('inline-size');
  expect(await transition('reduce')).to.not.contain('inline-size');
});
