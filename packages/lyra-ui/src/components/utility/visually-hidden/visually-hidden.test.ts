import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-visually-hidden.js';

type TestVisuallyHidden = HTMLElement & { updateComplete: Promise<unknown> };

it('collapses out of sight while remaining in the accessibility tree', async () => {
  const el = await fixture(html`<lr-visually-hidden>Skip to content</lr-visually-hidden>`);
  const style = getComputedStyle(el);
  // Rendered result, not stylesheet text: an element that were `display:none` would also be gone
  // from the a11y tree, which is exactly the failure this component must not have.
  expect(style.display).to.not.equal('none');
  expect(style.visibility).to.not.equal('hidden');
  expect(el.getBoundingClientRect().width).to.be.at.most(1);
  expect(el.getBoundingClientRect().height).to.be.at.most(1);
  expect(el.textContent?.trim()).to.equal('Skip to content');
  await expect(el).to.be.accessible();
});

it('becomes visible while focus is inside it', async () => {
  const el = await fixture<TestVisuallyHidden>(html`<lr-visually-hidden><a href="#main">Skip to content</a></lr-visually-hidden>`);
  el.querySelector('a')!.focus();
  await el.updateComplete;
  expect(el.getBoundingClientRect().height).to.be.greaterThan(1);
});

it('sizes its hidden box from the shared --lr-size-1px token, not the unrelated --lr-border-width-thin', async () => {
  const el = await fixture<TestVisuallyHidden>(html`<lr-visually-hidden>Skip to content</lr-visually-hidden>`);
  const style = getComputedStyle(el);
  expect(style.inlineSize).to.equal('1px');
  expect(style.blockSize).to.equal('1px');

  // Retheming an unrelated border-width token -- a plausible "no visible hairline borders" design
  // choice -- must not shrink this element to 0x0. It derives from --lr-size-1px, not
  // --lr-border-width-thin, even though both currently default to the same 1px value.
  document.documentElement.style.setProperty('--lr-theme-border-width-thin', '0');
  try {
    const rethemed = getComputedStyle(el);
    expect(rethemed.inlineSize, 'inline-size must not collapse to 0').to.equal('1px');
    expect(rethemed.blockSize, 'block-size must not collapse to 0').to.equal('1px');
  } finally {
    document.documentElement.style.removeProperty('--lr-theme-border-width-thin');
  }

  // The correct hook does reach it.
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-theme-size-1px', '3px');
  const sized = getComputedStyle(el);
  expect(sized.inlineSize).to.equal('3px');
  expect(sized.blockSize).to.equal('3px');
});

it('zeroes author margins while hidden and lets consumer reveal styling apply once focused', async () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    'lr-visually-hidden.probe { margin: 24px; } lr-visually-hidden.probe:focus-within { padding: 8px; border: 2px solid; }'
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    const el = await fixture<TestVisuallyHidden>(
      html`<lr-visually-hidden class="probe"><a href="#main">Skip to content</a></lr-visually-hidden>`
    );
    const hidden = getComputedStyle(el);
    expect(hidden.marginBlockStart).to.equal('0px');
    expect(hidden.marginInlineStart).to.equal('0px');
    expect(hidden.paddingInlineStart).to.equal('0px');
    el.querySelector('a')!.focus();
    await el.updateComplete;
    const revealed = getComputedStyle(el);
    expect(revealed.position).to.equal('static');
    expect(revealed.paddingInlineStart).to.equal('8px');
    expect(revealed.borderInlineStartWidth).to.equal('2px');
    expect(el.getBoundingClientRect().height).to.be.greaterThan(1);
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(entry => entry !== sheet);
  }
});
