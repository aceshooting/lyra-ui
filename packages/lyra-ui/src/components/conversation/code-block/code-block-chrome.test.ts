import { expect, fixture, oneEvent, waitUntil } from '@open-wc/testing';
import jsonGrammar from 'shiki/langs/json.mjs';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-code-block.js';
import '../../lr-code-block-core.js';
import type { LyraCodeBlock } from '../../lr-code-block.js';

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} keeps the highlighted line visible behind dark Shiki tokens`, async function () {
    this.timeout(20_000);
    const el = await fixture<LyraCodeBlock>(`<${name} data-lr-theme-scope code="true" highlight-lines="1"
      style="--lr-theme-color-text-normal:#eee; --lr-theme-color-surface-default:#111; --lr-code-block-highlighted-line-bg:teal"></${name}>`);
    el.languages = { json: jsonGrammar };
    el.language = 'json';
    const selector = '[data-dark-theme="true"] .shiki [data-highlighted] .line-source span[style*="--shiki-dark"]';
    await waitUntil(() => !!el.shadowRoot!.querySelector(selector), 'dark JSON token', { timeout: 15_000 });
    const token = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
    const expected = document.createElement('span');
    expected.style.color = token.style.getPropertyValue('--shiki-dark');
    expect(getComputedStyle(token).color).to.equal(expected.style.color);
    expect(getComputedStyle(token.closest('[data-highlighted]')!).backgroundColor).to.equal('rgb(0, 128, 128)');
    expect(getComputedStyle(token).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it(`${name} keeps code rows aligned when line numbers become activatable`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} line-numbers></${name}>`);
    el.style.setProperty('--lr-icon-button-size', '52px');
    el.code = '1\n2\n3';
    await el.updateComplete;
    const lineHeight = () => el.shadowRoot!.querySelector('.line')!.getBoundingClientRect().height;
    const before = lineHeight();
    expect(before).to.be.greaterThan(0);
    el.activatableLines = true;
    await el.updateComplete;
    expect(lineHeight()).to.be.closeTo(before, 1);
    expect(el.shadowRoot!.querySelector('button.line-gutter')!.getBoundingClientRect().width).to.be.at.least(52);
  });

  it(`${name} exposes padding, radius, header colors and line-number color for theming`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} line-numbers filename="a.js"></${name}>`);
    el.style.cssText = '--lr-code-block-padding:11px;--lr-code-block-radius:9px;--lr-code-block-header-bg:tan;--lr-code-block-header-color:navy;--lr-code-block-line-number-color:teal';
    const css = (selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!);
    expect(css('pre').paddingTop).to.equal('11px');
    expect(css('[part="base"]').borderTopLeftRadius).to.equal('9px');
    expect(css('[part="header"]').backgroundColor).to.equal('rgb(210, 180, 140)');
    expect(css('[part="filename"]').color).to.equal('rgb(0, 0, 128)');
    expect(css('.line-number').color).to.equal('rgb(0, 128, 128)');
  });

  for (const ok of [true, false]) {
    it(`${name} announces the localized clipboard result when success=${ok}`, async () => {
      const el = await fixture<LyraCodeBlock>(`<${name} code="source"></${name}>`);
      el.strings = { copiedToClipboard: 'Write complete', copyFailed: 'Write failed' };
      const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async () => { if (!ok) throw new Error(); },
      } });
      try {
        const completion = oneEvent(el, ok ? 'lr-copy' : 'lr-copy-error');
        el.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]')!.click();
        await completion;
        const entries = Array.from(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}] > *`), entry => entry.textContent);
        expect(entries).to.include(ok ? 'Write complete' : 'Write failed');
      } finally {
        if (previous) Object.defineProperty(navigator, 'clipboard', previous);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    });
  }
}

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} uses its default region name for whitespace-only labels`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} filename="main.ts" aria-label="   "></${name}>`);
    expect(el.shadowRoot!.querySelector('[role="group"]')!.getAttribute('aria-label')).to.equal('main.ts');
  });
}

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} keeps a short language legible beside a long filename`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} filename="application.ts" language="typescript" without-copy></${name}>`);
    el.style.inlineSize = '240px';
    el.filename = 'application'.repeat(30) + '.ts';
    await el.updateComplete;
    const language = el.shadowRoot!.querySelector<HTMLElement>('[part="language"]')!;
    expect(language.clientWidth).to.be.at.least(language.scrollWidth);
    const filename = el.shadowRoot!.querySelector<HTMLElement>('[part="filename"]')!;
    expect(filename.scrollWidth).to.be.greaterThan(filename.clientWidth);
  });

  it(`${name} paints a header divider only while the body is visible`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} collapsible collapsed></${name}>`);
    const divider = () => getComputedStyle(el.shadowRoot!.querySelector('[part="header"]')!).borderBlockEndWidth;
    expect(divider()).to.equal('0px');
    el.collapsed = false;
    await el.updateComplete;
    expect(parseFloat(divider())).to.be.greaterThan(0);
    el.collapsible = false;
    el.collapsed = true;
    await el.updateComplete;
    expect(parseFloat(divider())).to.be.greaterThan(0);
  });
}

it('reports a copy of empty source after the code attribute is removed', async () => {
  const el = await fixture<LyraCodeBlock>('<lr-code-block code="initial"></lr-code-block>');
  el.removeAttribute('code');
  await el.updateComplete;
  const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  try {
    const done = oneEvent(el, 'lr-copy');
    el.shadowRoot!.querySelector<HTMLElement>('[part~="copy-button"]')!.click();
    expect((await done as CustomEvent<{ text: string }>).detail.text).to.equal('');
  } finally {
    if (previous) Object.defineProperty(navigator, 'clipboard', previous);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

for (const name of ['lr-code-block', 'lr-code-block-core']) {
  it(`${name} keeps one localized disclosure name in both states`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} collapsible></${name}>`);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal('Toggle code');
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal('Toggle code');
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    toggle.click();
    await el.updateComplete;
    el.strings = { codeBlockToggle: 'Show or hide source' };
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal('Show or hide source');
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal('Show or hide source');
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  });

  it(`${name} lets a request listener own collapse state or retire the disclosure`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} collapsible></${name}>`);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    let commits = 0;
    let requests = 0;
    el.addEventListener('lr-toggle', () => commits++);
    el.addEventListener('lr-toggle-request', () => requests++);
    el.addEventListener('lr-toggle-request', () => { el.collapsed = false; }, { once: true });
    toggle.click();
    expect(el.collapsed).to.be.false;
    expect(commits).to.equal(0);
    el.addEventListener('lr-toggle-request', () => { el.collapsible = false; }, { once: true });
    toggle.click();
    expect(el.collapsed).to.be.false;
    expect(commits).to.equal(0);
    toggle.click();
    expect(requests).to.equal(2);
    el.collapsible = true;
    el.addEventListener('lr-toggle-request', () => el.remove(), { once: true });
    toggle.click();
    expect(el.collapsed).to.be.false;
    expect(commits).to.equal(0);
    toggle.click();
    expect(requests).to.equal(3);
  });

  it(`${name} observes reassigned header actions in the owner document`, async () => {
    const frame = await fixture<HTMLIFrameElement>('<iframe></iframe>');
    const el = document.createElement(name) as LyraCodeBlock;
    el.withoutCopy = true;
    const doc = frame.contentDocument!;
    const view = doc.defaultView!;
    const descriptor = Object.getOwnPropertyDescriptor(view, 'MutationObserver')!;
    const NativeObserver = view.MutationObserver;
    let observed = false;
    class RealmObserver extends NativeObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target === el && options?.attributeFilter?.includes('slot')) observed = true;
        super.observe(target, options);
      }
    }
    Object.defineProperty(view, 'MutationObserver', { ...descriptor, value: RealmObserver });
    try {
      doc.body.append(el);
      await el.updateComplete;
      const action = doc.createElement('button');
      el.append(action);
      action.slot = 'header-actions';
      await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="header"]')));
      expect(observed).to.be.true;
      action.slot = '';
      await waitUntil(() => !el.shadowRoot!.querySelector('[part="header"]'));
    } finally {
      el.remove();
      Object.defineProperty(view, 'MutationObserver', descriptor);
    }
  });

  for (const [selector, token] of [['[part="toggle"]', 'toggle'], ['.line-gutter', 'gutter']] as const) {
    it(`${name} themes the ${token} background in each pointer state`, async () => {
      const el = await fixture<LyraCodeBlock>(`<${name} collapsible line-numbers activatable-lines code="one"></${name}>`);
      const control = el.shadowRoot!.querySelector(selector)!;
      el.style.setProperty(`--lr-code-block-${token}-bg`, 'red');
      el.style.setProperty(`--lr-code-block-${token}-hover-bg`, 'green');
      el.style.setProperty(`--lr-code-block-${token}-active-bg`, 'blue');
      const background = () => getComputedStyle(control).backgroundColor;
      try {
        await resetMouse();
        expect(background()).to.equal('rgb(255, 0, 0)');
        await hoverUntilMatched(control, `hovering the ${token}`);
        await waitUntil(() => background() === 'rgb(0, 128, 0)');
        await sendMouse({ type: 'down' });
        await waitUntil(() => background() === 'rgb(0, 0, 255)');
      } finally {
        await resetMouse();
      }
    });
  }

  it(`${name} honors --lr-code-block-line-number-color on line buttons in light mode and --lr-code-block-gutter-hover-color in dark mode`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} line-numbers activatable-lines code="one\ntwo"></${name}>`);
    el.style.setProperty('--lr-code-block-line-number-color', 'rgb(12, 34, 56)');
    el.style.setProperty('--lr-code-block-gutter-hover-color', 'rgb(200, 10, 20)');
    const gutter = el.shadowRoot!.querySelector<HTMLButtonElement>('button.line-gutter')!;
    expect(getComputedStyle(gutter).color).to.equal('rgb(12, 34, 56)');

    el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!.setAttribute('data-dark-theme', 'true');
    expect(getComputedStyle(gutter).color).to.equal('rgb(12, 34, 56)');
    try {
      await hoverUntilMatched(gutter, 'dark mode gutter hover');
      await waitUntil(() => getComputedStyle(gutter).color === 'rgb(200, 10, 20)', 'dark mode gutter hover color applies');
    } finally {
      await resetMouse();
    }
  });

  for (const [selector, token] of [['[part="toggle"]', 'toggle'], ['button.line-gutter', 'gutter']] as const) {
    it(`${name} mixes ${token} active background from its custom hover background token`, async () => {
      // The pressed fill is read as soon as :active matches, so drop the background transition;
      // otherwise an engine reports a value still interpolating from the hover fill.
      const custom = await fixture<LyraCodeBlock>(`<${name} style="--lr-transition-interactive: none" collapsible line-numbers activatable-lines code="one"></${name}>`);
      const baseline = await fixture<LyraCodeBlock>(`<${name} style="--lr-transition-interactive: none" collapsible line-numbers activatable-lines code="one"></${name}>`);
      custom.style.setProperty(`--lr-code-block-${token}-hover-bg`, 'rgb(20, 140, 220)');
      const press = async (el: LyraCodeBlock): Promise<string> => {
        const control = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
        await hoverUntilMatched(control, `hovering ${token}`);
        await sendMouse({ type: 'down' });
        await waitUntil(() => control.matches(':active'), `pressing ${token}`);
        const bg = getComputedStyle(control).backgroundColor;
        await sendMouse({ type: 'up' });
        return bg;
      };
      try {
        const customBg = await press(custom);
        const baselineBg = await press(baseline);
        expect(customBg).to.not.equal(baselineBg);
        expect(customBg).to.not.equal('rgb(20, 140, 220)');
      } finally {
        await resetMouse();
      }
    });
  }

  it(`${name} centres the collapse toggle glyph with a zero line box`, async () => {
    const el = await fixture<LyraCodeBlock>(`<${name} collapsible code="one"></${name}>`);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    const glyph = toggle.querySelector<SVGSVGElement>('svg')!;
    const style = getComputedStyle(toggle);
    expect(style.lineHeight).to.equal('0px');
    const box = toggle.getBoundingClientRect();
    const ink = glyph.getBoundingClientRect();
    expect(Math.abs((ink.left + ink.width / 2) - (box.left + box.width / 2))).to.be.at.most(0.5);
    expect(Math.abs((ink.top + ink.height / 2) - (box.top + box.height / 2))).to.be.at.most(0.5);
  });
}

for (const dir of ['ltr', 'rtl'] as const) {
  it(`keeps the copy button in a 320px header beside a very long language name in ${dir}`, async () => {
    const el = await fixture<LyraCodeBlock>(`<lr-code-block dir="${dir}" style="inline-size:320px" language="${'W'.repeat(100)}" filename="a.ts" code="x"></lr-code-block>`);
    const box = (selector: string) => el.shadowRoot!.querySelector(selector)!.getBoundingClientRect();
    const [header, copy] = [box('[part="header"]'), box('[part~="copy-button"]')];
    expect(copy.width).to.be.greaterThan(0);
    expect(copy.left).to.be.at.least(header.left - 0.5);
    expect(copy.right).to.be.at.most(header.right + 0.5);
  });
}

it('keeps part and line colors of a plain block in a dark theme', async () => {
  const root = await fixture<HTMLElement>(`<div><style>.themed::part(pre) { background: rgb(1, 2, 3); color: rgb(4, 5, 6); }</style>
    <lr-code-block class="themed" data-lr-theme-scope code="a" line-numbers highlight-lines="1" style="--lr-theme-color-text-normal:#f2f2f2; --lr-theme-color-surface-default:#1a1a1a; --lr-code-block-line-number-color: rgb(7, 8, 9)"></lr-code-block></div>`);
  const shadow = root.querySelector('lr-code-block')!.shadowRoot!;
  await waitUntil(() => shadow.querySelector('[part="body"]')?.getAttribute('data-dark-theme') === 'true', 'the dark theme is known');
  const pre = getComputedStyle(shadow.querySelector('[part="pre"]')!);
  expect([pre.backgroundColor, pre.color]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
  expect(getComputedStyle(shadow.querySelector('.line-number')!).color).to.equal('rgb(7, 8, 9)');
});
