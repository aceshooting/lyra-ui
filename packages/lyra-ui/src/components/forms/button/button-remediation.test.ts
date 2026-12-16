import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-color-picker.js';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import '../../lr-icon-button.js';
import type { LyraButton } from '../../lr-button.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('lr-button semantic state forwarding', () => {
  it('forwards pressed and current state reactively without adding a second role owner', async () => {
    const action = await fixture<LyraButton>(html`<lr-button aria-pressed="true" aria-current="page">Monthly</lr-button>`);
    const control = (): HTMLElement => action.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    expect(control().getAttribute('aria-pressed')).to.equal('true');
    expect(control().getAttribute('aria-current')).to.equal('page');
    expect(action.hasAttribute('role')).to.equal(false);
    expect(action.hasAttribute('tabindex')).to.equal(false);
    for (const value of ['false', 'mixed', 'true']) {
      action.ariaPressed = value;
      await action.updateComplete;
      expect(control().getAttribute('aria-pressed')).to.equal(value);
    }
    for (const value of ['step', 'location', 'date', 'time', 'true', 'false']) {
      action.setAttribute('aria-current', value);
      await action.updateComplete;
      expect(control().getAttribute('aria-current')).to.equal(value);
    }
    action.href = '#monthly';
    await action.updateComplete;
    expect(control().localName).to.equal('a');
    // `aria-pressed` deliberately stops at the anchor: only a button can be a toggle, so `link`
    // does not allow it and forwarding it fails axe's aria-allowed-attr. `aria-current` is global
    // and does forward.
    expect(control().hasAttribute('aria-pressed')).to.equal(false);
    expect(control().getAttribute('aria-current')).to.equal('false');
    action.removeAttribute('aria-pressed');
    action.removeAttribute('aria-current');
    await action.updateComplete;
    expect(control().hasAttribute('aria-pressed')).to.equal(false);
    expect(control().hasAttribute('aria-current')).to.equal(false);
    action.href = undefined;
    await action.updateComplete;
    expect(control().localName).to.equal('button');
    expect(control().hasAttribute('aria-pressed')).to.equal(false);
  });

  it('omits unsupported or empty state tokens and preserves the unset native action', async () => {
    const action = await fixture<LyraButton>(html`<lr-button>Save</lr-button>`);
    const control = action.shadowRoot!.querySelector('button')!;
    expect(control.hasAttribute('aria-pressed')).to.equal(false);
    expect(control.hasAttribute('aria-current')).to.equal(false);
    for (const value of ['', 'invalid', 'true false']) {
      action.setAttribute('aria-pressed', value);
      action.setAttribute('aria-current', value);
      await action.updateComplete;
      expect(control.hasAttribute('aria-pressed')).to.equal(false);
      expect(control.hasAttribute('aria-current')).to.equal(false);
    }
  });

  it('keeps the pressed owner focused through native keyboard activation and disabled changes', async () => {
    const action = await fixture<LyraButton>(html`<lr-button aria-pressed="false">Monthly</lr-button>`);
    let clicks = 0;
    action.addEventListener('click', () => {
      clicks++;
      action.ariaPressed = action.ariaPressed === 'true' ? 'false' : 'true';
    });
    const control = action.shadowRoot!.querySelector('button')!;
    action.focus();
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => control.getAttribute('aria-pressed') === 'true');
    expect(clicks).to.equal(1);
    expect(action.shadowRoot!.activeElement?.localName).to.equal('button');
    await sendKeys({ press: 'Space' });
    await waitUntil(() => control.getAttribute('aria-pressed') === 'false');
    expect(clicks).to.equal(2);
    action.disabled = true;
    action.ariaPressed = 'mixed';
    await action.updateComplete;
    expect(control.disabled).to.equal(true);
    expect(control.getAttribute('aria-pressed')).to.equal('mixed');
    action.click();
    expect(clicks).to.equal(2);
  });

  it('exposes accessible toggle buttons and current links including disabled navigation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-button aria-pressed="false">Monthly</lr-button>
      <lr-button href="#overview" aria-current="page">Overview</lr-button>
    </div>`);
    await expect(wrapper).to.be.accessible();
    const link = wrapper.querySelectorAll<LyraButton>('lr-button')[1]!;
    link.disabled = true;
    await link.updateComplete;
    const control = link.shadowRoot!.querySelector('a')!;
    expect(control.getAttribute('aria-current')).to.equal('page');
    expect(control.hasAttribute('href')).to.equal(false);
    expect(control.getAttribute('aria-disabled')).to.equal('true');
    link.removeAttribute('aria-current');
    await link.updateComplete;
    expect(control.hasAttribute('aria-current')).to.equal(false);
  });
});

for (const tag of ['lr-button', 'lr-icon-button'] as const) {
  describe(`${tag} external description identity`, () => {
    it('follows same-ID replacement and live source mutations while preserving other ARIA', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="action-description">External</span><span id="action-controls">Controlled</span>
        ${tag === 'lr-button'
          ? html`<lr-button aria-describedby="action-description missing action-description" aria-controls="action-controls" aria-label="Action">Action</lr-button>`
          : html`<lr-icon-button aria-describedby="action-description missing action-description" aria-controls="action-controls" aria-label="Action"></lr-icon-button>`}
      </div>`);
      const action = wrapper.querySelector<LyraButton | LyraIconButton>(tag)!;
      const source = wrapper.querySelector('span')!;
      const owner = (): HTMLElement => action.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
      const refs = (): readonly Element[] => owner().ariaDescribedByElements ?? [];
      await waitUntil(() => refs()[0] === source);
      expect(refs().length).to.equal(1);
      const replacement = document.createElement('span');
      replacement.id = source.id;
      replacement.textContent = 'Replacement';
      source.replaceWith(replacement);
      await waitUntil(() => refs()[0] === replacement);
      expect(refs()[0]?.textContent).to.equal('Replacement');
      expect(owner().getAttribute('aria-label')).to.equal('Action');
      expect(owner().ariaControlsElements?.[0] === wrapper.querySelector('#action-controls')).to.equal(true);
      replacement.remove();
      await waitUntil(() => refs().length === 0);
      wrapper.prepend(replacement);
      await waitUntil(() => refs()[0] === replacement);
      replacement.id = 'renamed-action-description';
      await waitUntil(() => refs().length === 0);
      action.setAttribute('aria-describedby', replacement.id);
      await waitUntil(() => refs()[0] === replacement);
      action.removeAttribute('aria-describedby');
      await waitUntil(() => refs().length === 0);
      action.remove();
      action.setAttribute('aria-describedby', replacement.id);
      wrapper.append(action);
      await waitUntil(() => refs()[0] === replacement);
      action.href = '#local-action';
      await action.updateComplete;
      expect(owner().localName).to.equal('a');
      await waitUntil(() => refs()[0] === replacement);
      action.href = undefined;
      await action.updateComplete;
      expect(owner().localName).to.equal('button');
      await waitUntil(() => refs()[0] === replacement);
    });

    it('resolves descriptions from its current host shadow root and adopted document', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe></div>`);
      const scope = document.createElement('div');
      wrapper.append(scope);
      const root = scope.attachShadow({ mode: 'open' });
      root.innerHTML = `<span id="scoped-action-description">Scoped</span><${tag} aria-label="Action" aria-describedby="scoped-action-description"></${tag}>`;
      const action = root.querySelector<LyraButton | LyraIconButton>(tag)!;
      await action.updateComplete;
      const refs = (): readonly Element[] => action.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.ariaDescribedByElements ?? [];
      await waitUntil(() => refs()[0] === root.querySelector('span'));
      const targetDocument = wrapper.querySelector('iframe')!.contentDocument!;
      const target = targetDocument.createElement('span');
      target.id = 'scoped-action-description';
      target.textContent = 'Adopted';
      targetDocument.body.append(target, action);
      await waitUntil(() => refs()[0] === target);
      expect(refs().length).to.equal(1);
    });
  });
}

it('keeps keyboard focus on the host while loading, then hands it back', async () => {
  const el = await fixture<LyraButton>(html`<lr-button>Save</lr-button>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await focusByKeyboard(el);
  expect(el.shadowRoot!.activeElement === base, 'precondition: the button holds focus').to.equal(true);
  el.loading = true;
  await el.updateComplete;
  await nextFrame();
  await nextFrame();
  expect(document.activeElement === el, 'focus parks on the host').to.equal(true);
  el.loading = false;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === base, 'focus returns to the button').to.equal(true);
  expect(el.hasAttribute('tabindex'), 'the temporary tabindex is removed').to.equal(false);
});

for (const setting of ['authored tabindex', 'consumer shadow root', 'tabindex changed while loading', 'focus moved while loading'] as const) {
  it(`restores only parked focus with ${setting}`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button>Elsewhere</button><div></div></div>`);
    const root = setting === 'authored tabindex' ? wrapper : wrapper.lastElementChild!.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-button') as LyraButton;
    if (setting === 'authored tabindex') el.tabIndex = 3;
    root.append(el);
    await el.updateComplete;
    await focusByKeyboard(el, document.body);
    el.loading = true;
    await el.updateComplete;
    if (setting === 'tabindex changed while loading') el.tabIndex = 2;
    const elsewhere = wrapper.querySelector('button')!;
    if (setting === 'focus moved while loading') await focusByKeyboard(elsewhere);
    el.loading = false;
    await el.updateComplete;
    if (setting === 'focus moved while loading') expect(document.activeElement === elsewhere).to.equal(true);
    else expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part~="base"]')).to.equal(true);
    expect(el.getAttribute('tabindex')).to.equal(setting === 'authored tabindex' ? '3' : setting === 'tabindex changed while loading' ? '2' : null);
  });
}

it('names itself from an external label without its hidden helper text', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><label for="hidden-helper-button">Save <span aria-hidden="true">Ctrl+S</span></label><lr-button id="hidden-helper-button">Go</lr-button></div>`);
  const el = wrapper.querySelector<LyraButton>('lr-button')!;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Save');
});

it('matches type case-insensitively, like a native button', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-button type="Submit">Go</lr-button></form>`);
  const el = form.querySelector<LyraButton>('lr-button')!;
  expect(el.type).to.equal('submit');
  let submitted = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitted += 1;
  });
  el.click();
  expect(submitted).to.equal(1);
  (el as unknown as { type: string }).type = 'RESET';
  expect(el.type).to.equal('reset');
});

describe('lr-button as the default submit button for native fields', () => {
  it('submits from a field in an iframe form after adopting the submit button', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe><lr-button type="submit">Go</lr-button></div>`);
    const button = wrapper.querySelector<LyraButton>('lr-button')!;
    const doc = wrapper.querySelector('iframe')!.contentDocument!;
    const form = doc.createElement('form');
    const field = doc.createElement('input');
    form.append(field, doc.createElement('input'), button);
    doc.body.append(form);
    await button.updateComplete;
    let submissions = 0;
    form.addEventListener('submit', event => { event.preventDefault(); submissions++; });
    await focusByKeyboard(field);
    await sendKeys({ press: 'Enter' });
    expect(submissions).to.equal(1);
  });

  const enterIn = async (markup: string, target = 'input'): Promise<FormData[]> => {
    const form = await fixture<HTMLFormElement>(markup);
    const submissions: FormData[] = [];
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions.push(new FormData(form, (event as SubmitEvent).submitter));
    });
    form.querySelector<HTMLElement>(target)!.focus();
    await sendKeys({ press: 'Enter' });
    return submissions;
  };

  it('submits nothing past a disabled lr-button', async () => {
    const submissions = await enterIn('<form><input name="q" value="x"><lr-button type="submit" disabled>Go</lr-button></form>');
    expect(submissions).to.have.length(0);
  });

  it('submits with the lr-button name and value', async () => {
    const submissions = await enterIn('<form><input name="q" value="x"><lr-button type="submit" name="op" value="search">Go</lr-button></form>');
    expect(submissions).to.have.length(1);
    expect(submissions[0]!.get('op')).to.equal('search');
  });

  it('submits from one of several native fields', async () => {
    const submissions = await enterIn('<form><input name="a"><input name="b"><lr-button type="submit">Go</lr-button></form>');
    expect(submissions).to.have.length(1);
  });

  it('leaves Enter in a native checkbox alone', async () => {
    const submissions = await enterIn('<form><input type="checkbox" name="c"><lr-button type="submit">Go</lr-button></form>');
    expect(submissions).to.have.length(0);
  });
});

for (const tag of ['lr-button', 'lr-icon-button', 'lr-color-picker'] as const) {
  it(`distinguishes ${tag} hover and press under forced colors`, async () => {
    const host = await fixture<HTMLElement>(`<${tag} aria-label="Choose">Choose</${tag}>`);
    const control = host.shadowRoot!.querySelector<HTMLElement>(tag === 'lr-color-picker' ? '[part~="trigger"]' : '[part~="button"]')!;
    try {
      await setForcedColors('active');
      await hoverUntilMatched(control, 'button receives the pointer');
      expect(getComputedStyle(control).outlineStyle).to.equal('solid');
      await sendMouse({ type: 'down', button: 'left' });
      await waitUntil(() => getComputedStyle(control).outlineStyle === 'double');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
}

describe('lr-button alias, label and mode consistency', () => {
  const baseOf = (el: LyraButton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const settle = async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it('paints the Shoelace default and text variant spellings exactly like neutral', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-button variant="default" appearance="outlined">A</lr-button>
      <lr-button variant="neutral" appearance="outlined">B</lr-button>
      <lr-button variant="text">C</lr-button>
      <lr-button variant="neutral" appearance="plain">D</lr-button>
    </div>`);
    const buttons = [...wrapper.querySelectorAll<LyraButton>('lr-button')];
    await Promise.all(buttons.map((button) => button.updateComplete));
    const paint = (el: LyraButton): string => {
      const host = getComputedStyle(el);
      return [
        getComputedStyle(baseOf(el)).color,
        host.getPropertyValue('--_lr-button-hover-color').trim(),
        host.getPropertyValue('--_lr-button-active-color').trim(),
      ].join(' | ');
    };
    const [defaultOutlined, neutralOutlined, text, neutralPlain] = buttons as [LyraButton, LyraButton, LyraButton, LyraButton];
    // The neutral-only selectors rely on the host attribute settling on the canonical token.
    expect(buttons.map((button) => button.getAttribute('variant'))).to.deep.equal(['neutral', 'neutral', 'neutral', 'neutral']);
    expect(paint(defaultOutlined), 'default spelling').to.equal(paint(neutralOutlined));
    expect(paint(text), 'text spelling').to.equal(paint(neutralPlain));
  });

  it('keeps an author aria-label that repeats the external label text', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><label for="same-name-button">Save</label><lr-button id="same-name-button">Go</lr-button></div>`);
    const el = wrapper.querySelector<LyraButton>('lr-button')!;
    await el.updateComplete;
    expect(baseOf(el).getAttribute('aria-label')).to.equal('Save');
    el.setAttribute('aria-label', 'Save');
    await el.updateComplete;
    expect(baseOf(el).getAttribute('aria-label'), 'author name survives').to.equal('Save');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(baseOf(el).getAttribute('aria-label'), 'external name returns').to.equal('Save');
  });

  it('ignores a click on interactive content inside its label', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <label for="nested-action-button">Save <button type="button">details</button></label>
      <lr-button id="nested-action-button">Go</lr-button>
    </div>`);
    const el = wrapper.querySelector<LyraButton>('lr-button')!;
    await el.updateComplete;
    let activations = 0;
    el.addEventListener('click', (event) => { if (event.composedPath()[0] !== el) activations += 1; });
    wrapper.querySelector<HTMLButtonElement>('label button')!.click();
    await settle();
    expect(activations, 'nested interactive content').to.equal(0);
    wrapper.querySelector('label')!.click();
    await settle();
    expect(activations, 'the label text itself').to.equal(1);
  });

  it('treats a safe href as link mode before its first render', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    const el = document.createElement('lr-button') as LyraButton;
    el.href = 'https://example.com/';
    el.required = true;
    form.append(el);
    expect(form.checkValidity(), 'a link is never a form action').to.equal(true);
    expect(el.matches(':state(link)')).to.equal(true);
    await el.updateComplete;
    expect(baseOf(el).localName).to.equal('a');
    el.href = undefined;
    expect(form.checkValidity(), 'button mode restores the requirement').to.equal(false);
    await el.updateComplete;
    expect(el.matches(':state(link)')).to.equal(false);
  });

  it('drops the caret alias attribute once withCaret is cleared', async () => {
    const el = await fixture<LyraButton>(html`<lr-button caret>Menu</lr-button>`);
    el.withCaret = false;
    await el.updateComplete;
    expect(el.caret).to.equal(false);
    expect(el.hasAttribute('caret')).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="caret"]').length).to.equal(0);
  });

  it('classifies a forwarded adornment slot by its flattened content', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<lr-button><slot name="icon" slot="start"></slot>Go</lr-button>';
    const el = root.querySelector<LyraButton>('lr-button')!;
    await el.updateComplete;
    const start = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
    expect(start().hidden, 'an empty forwarded slot collapses').to.equal(true);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('slot', 'icon');
    host.append(icon);
    await waitUntil(() => !start().hidden, 'forwarded content never revealed the wrapper');
    expect(start().hasAttribute('data-graphic'), 'a single forwarded glyph is a graphic').to.equal(true);
  });

  it('normalizes and reflects post-upgrade alias and unknown variant attributes with neutral contrast', async () => {
    const neutral = await fixture<LyraButton>(html`<lr-button variant="neutral" appearance="outlined">A</lr-button>`);
    const target = await fixture<LyraButton>(html`<lr-button appearance="outlined">B</lr-button>`);
    await Promise.all([neutral.updateComplete, target.updateComplete]);
    const neutralColor = getComputedStyle(baseOf(neutral)).color;
    for (const raw of ['default', 'text', 'unsupported']) {
      target.setAttribute('variant', raw);
      await target.updateComplete;
      expect(target.variant, `property for ${raw}`).to.equal('neutral');
      expect(target.getAttribute('variant'), `attribute for ${raw}`).to.equal('neutral');
      expect(getComputedStyle(baseOf(target)).color, `contrast color for ${raw}`).to.equal(neutralColor);
      expect(getComputedStyle(target).getPropertyValue('--_lr-button-hover-color').trim(), `no chromatic hover for ${raw}`).to.equal('');
    }
    target.variant = 'brand';
    await target.updateComplete;
    (target as unknown as { variant: string }).variant = 'unknown';
    await target.updateComplete;
    expect(target.variant).to.equal('neutral');
    expect(target.getAttribute('variant')).to.equal('neutral');
  });

  it('removes temporary loading tabindex on disconnect, avoids dangling aria-describedby strings, and transitions border-color', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <span id="btn-desc-note">Helper</span>
      <lr-button aria-describedby="btn-desc-note">Save</lr-button>
    </div>`);
    const el = wrapper.querySelector<LyraButton>('lr-button')!;
    await el.updateComplete;
    const base = baseOf(el);
    expect(base.ariaDescribedByElements?.[0] === wrapper.querySelector('#btn-desc-note'), 'the external note describes the button').to.equal(true);
    expect(base.getAttribute('aria-describedby'), 'no stale string idref on shadow button').to.equal('');
    el.requestUpdate();
    await el.updateComplete;
    expect(base.getAttribute('aria-describedby'), 're-render does not rewrite a dangling idref string').to.equal('');
    expect(base.ariaDescribedByElements?.[0] === wrapper.querySelector('#btn-desc-note'), 'the external note describes the button').to.equal(true);
    expect(getComputedStyle(base).transitionProperty).to.include('border-color');
    await focusByKeyboard(el);
    el.loading = true;
    await el.updateComplete;
    expect(el.getAttribute('tabindex')).to.equal('-1');
    el.remove();
    expect(el.hasAttribute('tabindex'), 'temporary tabindex cleared on disconnect').to.equal(false);
  });
});

describe('lr-button disabled links, live disablement and blank names', () => {
  const base = (el: LyraButton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

  for (const state of ['disabled', 'loading'] as const) {
    it(`keeps a ${state} link button unfocusable and swallows its clicks`, async () => {
      const el = await fixture<LyraButton>(html`<lr-button href="https://example.com/" ?disabled=${state === 'disabled'} ?loading=${state === 'loading'}>Open</lr-button>`);
      const anchor = base(el);
      expect(anchor.localName).to.equal('a');
      const events: string[] = [];
      for (const type of ['click', 'focus']) el.addEventListener(type, () => events.push(type));
      expect(anchor.hasAttribute('tabindex')).to.equal(false);
      anchor.focus();
      expect(el.shadowRoot!.activeElement === null).to.equal(true);
      anchor.click();
      expect(events).to.deep.equal([]);
    });
  }

  it('does not hand parked loading focus to a link that became disabled', async () => {
    const el = await fixture<LyraButton>(html`<lr-button href="https://example.com/">Open</lr-button>`);
    await focusByKeyboard(el);
    expect(el.shadowRoot!.activeElement === base(el), 'precondition').to.equal(true);
    el.loading = true;
    await el.updateComplete;
    el.disabled = true;
    el.loading = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === base(el)).to.equal(false);
  });

  it('refuses focus and submission in the same task its fieldset becomes disabled', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-button type="submit">Send</lr-button></fieldset></form>`);
    const el = form.querySelector<LyraButton>('lr-button')!;
    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits++; });
    form.querySelector('fieldset')!.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.click();
    base(el).click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(submits).to.equal(0);
  });

  for (const mutation of ['fieldset', 'link'] as const) {
    it(`does not run its form action when a click listener switches it to ${mutation === 'link' ? 'link mode' : 'a disabled fieldset'}`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-button type="submit">Send</lr-button></fieldset></form>`);
      const el = form.querySelector<LyraButton>('lr-button')!;
      let submits = 0;
      form.addEventListener('submit', (event) => { event.preventDefault(); submits++; });
      el.addEventListener('click', () => {
        if (mutation === 'fieldset') form.querySelector('fieldset')!.disabled = true;
        else el.href = 'https://example.com/';
      }, { once: true });
      base(el).click();
      await new Promise((resolve) => setTimeout(resolve));
      expect(submits).to.equal(0);
    });
  }

  it('swallows a link click in the same task its fieldset becomes disabled', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-button href="#same-task">Open</lr-button></fieldset>`);
    const el = fieldset.querySelector<LyraButton>('lr-button')!;
    const prevented: boolean[] = [];
    let clicks = 0;
    el.addEventListener('click', (event) => { clicks++; event.preventDefault(); });
    fieldset.disabled = true;
    const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    base(el).dispatchEvent(click);
    prevented.push(click.defaultPrevented);
    expect(clicks, 'the host click listener never runs').to.equal(0);
    expect(prevented, 'the navigation is cancelled').to.deep.equal([true]);
    fieldset.disabled = false;
    await el.updateComplete;
    base(el).click();
    expect(clicks).to.equal(1);
  });

  it('treats a whitespace-only host aria-label as absent', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <label for="blank-name-button">Save draft</label>
      <lr-button id="blank-name-button" aria-label="   ">Go</lr-button>
      <lr-button aria-label="  ">Visible</lr-button>
      <lr-button aria-label="">Opted out</lr-button>
    </div>`);
    const [labelled, blank, empty] = [...wrapper.querySelectorAll<LyraButton>('lr-button')] as [LyraButton, LyraButton, LyraButton];
    await Promise.all([labelled.updateComplete, blank.updateComplete, empty.updateComplete]);
    await waitUntil(() => base(labelled).getAttribute('aria-label') === 'Save draft', 'the external label names the button');
    expect(base(blank).hasAttribute('aria-label')).to.equal(false);
    expect(base(empty).getAttribute('aria-label'), 'an explicit empty opt-out is preserved').to.equal('');
  });
});

describe('button focus in the task that disables it', () => {
  const blocks = {
    'fieldset disabled': (el: LyraButton) => { el.closest('fieldset')!.disabled = true; },
    disabled: (el: LyraButton) => { el.disabled = true; },
    loading: (el: LyraButton) => { el.loading = true; },
  };
  for (const [name, block] of Object.entries(blocks)) {
    for (const href of [undefined, '#target']) {
      it(`relays no focus from a rendered ${href ? 'link' : 'button'} once ${name}`, async () => {
        const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-button .href=${href}>Go</lr-button></fieldset>`);
        const el = fieldset.querySelector<LyraButton>('lr-button')!;
        await el.updateComplete;
        const control = el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
        let focuses = 0;
        el.addEventListener('focus', () => focuses++);
        await focusByKeyboard(control);
        expect(focuses, 'enabled').to.equal(1);
        control.blur();
        block(el);
        control.focus();
        expect(el.shadowRoot!.activeElement === control, 'the control is still focusable').to.equal(true);
        expect(focuses).to.equal(1);
      });
    }
  }
});
