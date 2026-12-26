import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { registerLyraLocaleDelta } from '../../../internal/localization.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';

function part<T extends HTMLElement = HTMLElement>(picker: LyraColorPicker, name: string): T {
  return picker.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

function changes(picker: LyraColorPicker): string[] {
  const events: string[] = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) {
    picker.addEventListener(name, () => events.push(name));
  }
  return events;
}

describe('color picker disabled draft and action boundaries', () => {
  it('mounts the editor only while open or inline and applies closed-state value changes on reopening', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker opacity value="#ff0000"
      swatches="#ff0000;#0000ff"></lr-color-picker>`);
    const panel = part(picker, 'panel');
    const editorParts = () => panel.querySelectorAll('[part~="grid"], [part~="input"], [part~="swatch"]');
    expect(editorParts().length).to.equal(0);
    picker.show();
    await picker.updateComplete;
    expect(editorParts().length).to.equal(4);
    picker.hide();
    await picker.updateComplete;
    expect(editorParts().length).to.equal(0);
    picker.value = '#0000ff';
    await picker.updateComplete;
    expect(editorParts().length).to.equal(0);
    picker.show();
    await picker.updateComplete;
    expect(part<HTMLInputElement>(picker, 'input').value).to.equal('#0000ffff');
    picker.hide();
    picker.inline = true;
    await picker.updateComplete;
    expect(editorParts().length).to.equal(4);
  });

  for (const draft of ['', '#00ff00']) {
    it(`preserves the enabled ${draft === '' ? 'empty' : 'nonempty'} native draft through unrelated updates`, async () => {
      const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000"></lr-color-picker>`);
      const input = part<HTMLInputElement>(picker, 'input');
      const events = changes(picker);
      input.focus();
      input.select();
      await sendKeys({ press: 'Backspace' });
      if (draft) await sendKeys({ type: draft });
      expect(input.value).to.equal(draft);
      picker.hint = 'Choose a color';
      await picker.updateComplete;
      expect(input.value).to.equal(draft);
      expect(picker.shadowRoot!.activeElement === input).to.equal(true);
      expect(picker.value).to.equal('#ff0000');
      expect(events).to.deep.equal([]);
      picker.disabled = true;
      await picker.updateComplete;
      expect(input.value).to.equal('#ff0000');
      expect(picker.value).to.equal('#ff0000');
      expect(events).to.deep.equal([]);
    });
  }

  for (const channel of ['property', 'attribute', 'fieldset']) {
    it(`discards a real dirty native draft when ${channel} disablement forces change`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-color-picker inline value="#ff0000"></lr-color-picker></fieldset>`);
      const picker = fieldset.querySelector('lr-color-picker')!;
      const input = part<HTMLInputElement>(picker, 'input');
      const events = changes(picker);
      input.focus();
      input.select();
      await sendKeys({ type: '#00ff00' });
      expect(input.value).to.equal('#00ff00');
      expect(picker.value).to.equal('#ff0000');
      if (channel === 'fieldset') fieldset.disabled = true;
      else if (channel === 'attribute') picker.setAttribute('disabled', '');
      else picker.disabled = true;
      await picker.updateComplete;
      expect(picker.value).to.equal('#ff0000');
      expect(events).to.deep.equal([]);
      expect(input.value).to.equal('#ff0000');
      fieldset.disabled = false;
      picker.disabled = false;
      await picker.updateComplete;
      input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      expect(picker.value).to.equal('#ff0000');
      expect(events).to.deep.equal([]);
    });

    for (const action of ['input', 'change', 'Enter', 'swatch', 'format']) {
      it(`blocks same-task ${action} after ${channel} disablement`, async () => {
        const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-color-picker inline value="#ff0000" swatches="#00ff00"></lr-color-picker></fieldset>`);
        const picker = fieldset.querySelector('lr-color-picker')!;
        const events = changes(picker);
        const input = part<HTMLInputElement>(picker, 'input');
        if (channel === 'fieldset') fieldset.disabled = true;
        else if (channel === 'attribute') picker.setAttribute('disabled', '');
        else picker.disabled = true;
        if (action === 'swatch') part<HTMLButtonElement>(picker, 'swatch').click();
        else if (action === 'format') part<HTMLButtonElement>(picker, 'format-button').click();
        else {
          input.value = '#00ff00';
          if (action === 'Enter') input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
          else input.dispatchEvent(new Event(action, { bubbles: true, composed: true }));
        }
        await picker.updateComplete;
        expect(picker.value).to.equal('#ff0000');
        expect(picker.format).to.equal('hex');
        expect(events).to.deep.equal([]);
        fieldset.disabled = false;
        picker.disabled = false;
        await picker.updateComplete;
        expect(input.value).to.equal('#ff0000');
      });
    }
  }

  it('retains enabled native blur commits and silent format changes', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000"></lr-color-picker>`);
    const input = part<HTMLInputElement>(picker, 'input');
    const events = changes(picker);
    input.focus();
    input.select();
    await sendKeys({ type: '#00ff00' });
    input.blur();
    await picker.updateComplete;
    expect(picker.value).to.equal('#00ff00');
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    events.length = 0;
    part<HTMLButtonElement>(picker, 'format-button').click();
    await picker.updateComplete;
    expect(picker.format).to.equal('rgb');
    expect(picker.value).to.equal('rgb(0, 255, 0)');
    expect(events).to.deep.equal([]);
  });

  it('leaves the native first-legend exception interactive', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset disabled><legend><lr-color-picker inline value="#ff0000" swatches="#00ff00"></lr-color-picker></legend></fieldset>`);
    const picker = fieldset.querySelector('lr-color-picker')!;
    part<HTMLButtonElement>(picker, 'swatch').click();
    expect(picker.value).to.equal('#00ff00');
  });
});

describe('color picker trigger external descriptions', () => {
  it('updates external identities before local guidance through source changes and reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><span id="color-external">External</span><lr-color-picker aria-describedby="color-external missing color-external" hint="Hint" error-text="Error" value="#ff0000"></lr-color-picker></div>`);
    const picker = wrapper.querySelector('lr-color-picker')!;
    const source = wrapper.querySelector('span')!;
    const refs = (): readonly Element[] => part(picker, 'trigger').ariaDescribedByElements ?? [];
    const localIds = refs().map((node) => node.id);
    await waitUntil(() => refs()[0] === source);
    expect(refs().slice(1).map((node) => node.id)).to.deep.equal(localIds.filter((id) => id !== source.id));
    expect(refs().some((node) => node === part(picker, 'hint'))).to.equal(true);
    expect(refs().some((node) => node === part(picker, 'error'))).to.equal(true);
    const replacement = document.createElement('span');
    replacement.id = source.id;
    source.replaceWith(replacement);
    await waitUntil(() => refs()[0] === replacement);
    replacement.textContent = 'Replacement';
    expect(refs()[0]?.textContent).to.equal('Replacement');
    replacement.remove();
    await waitUntil(() => !refs().includes(replacement));
    wrapper.prepend(replacement);
    await waitUntil(() => refs()[0] === replacement);
    replacement.id = 'color-renamed';
    await waitUntil(() => !refs().includes(replacement));
    picker.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => refs()[0] === replacement);
    picker.hint = '';
    await picker.updateComplete;
    await waitUntil(() => !refs().includes(part(picker, 'hint')));
    picker.removeAttribute('aria-describedby');
    await waitUntil(() => !refs().includes(replacement));
    picker.remove();
    picker.setAttribute('aria-describedby', replacement.id);
    wrapper.append(picker);
    await waitUntil(() => refs()[0] === replacement);
    picker.inline = true;
    await picker.updateComplete;
    expect(picker.shadowRoot!.querySelectorAll('[part="trigger"]').length).to.equal(0);
    picker.inline = false;
    await picker.updateComplete;
    await waitUntil(() => refs()[0] === replacement);
  });

  it('resolves in the host shadow root and current adopted document', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe></div>`);
    const scope = document.createElement('div');
    wrapper.append(scope);
    const root = scope.attachShadow({ mode: 'open' });
    root.innerHTML = '<span id="color-scoped">Scoped</span><lr-color-picker aria-describedby="color-scoped"></lr-color-picker>';
    const picker = root.querySelector('lr-color-picker')!;
    await picker.updateComplete;
    const refs = (): readonly Element[] => part(picker, 'trigger').ariaDescribedByElements ?? [];
    await waitUntil(() => refs()[0] === root.querySelector('span'));
    const targetDocument = wrapper.querySelector('iframe')!.contentDocument!;
    const target = targetDocument.createElement('span');
    target.id = 'color-scoped';
    targetDocument.body.append(target, picker);
    await waitUntil(() => refs()[0] === target);
  });
});

function press(target: HTMLElement, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
  target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, composed: true }));
}

describe('color picker palette', () => {
  const palette = [
    { color: '#ff0000', label: 'Red' },
    { color: '#00ff00', label: 'Green' },
    { color: '#0000ff', label: 'Blue', disabled: true },
    { color: '#ffff00', label: 'Yellow' },
  ];

  it('is one roving radiogroup with a single tab stop', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#00ff00" .swatches=${palette}></lr-color-picker>`);
    expect(part(picker, 'swatches').getAttribute('role')).to.equal('radiogroup');
    const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
    expect(radios.map((radio) => radio.getAttribute('role'))).to.deep.equal(['radio', 'radio', 'radio', 'radio']);
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).to.deep.equal(['false', 'true', 'false', 'false']);
    expect(radios.map((radio) => radio.tabIndex)).to.deep.equal([-1, 0, -1, -1]);
    await expect(picker).to.be.accessible();
  });

  it('moves, selects and wraps with the arrow keys, skipping disabled entries', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#00ff00" .swatches=${palette}></lr-color-picker>`);
    const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
    radios[1]!.focus();
    press(radios[1]!, 'ArrowRight');
    expect(picker.value).to.equal('#ffff00');
    expect(picker.shadowRoot!.activeElement === radios[3]).to.equal(true);
    press(radios[3]!, 'ArrowDown');
    expect(picker.value).to.equal('#ff0000');
    press(radios[0]!, 'End');
    expect(picker.value).to.equal('#ffff00');
    press(radios[3]!, 'Home');
    expect(picker.value).to.equal('#ff0000');
  });
});

it('parses a palette once instead of on every render', async () => {
  const swatches = Array.from({ length: 100 }, (_, index) => `oklch(0.6 0.1 ${index * 3})`);
  const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline .swatches=${swatches}></lr-color-picker>`);
  await picker.updateComplete;
  let probes = 0;
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.style.visibility === 'hidden') probes += 1;
      }
    }
  });
  observer.observe(document.body, { childList: true });
  for (const value of ['#112233', '#223344', '#334455']) {
    picker.value = value;
    await picker.updateComplete;
  }
  observer.disconnect();
  expect(probes).to.equal(0);
});

it('normalizes format to its supported vocabulary', async () => {
  const upper = await fixture<LyraColorPicker>(html`<lr-color-picker format="HEX" value="#ff0000"></lr-color-picker>`);
  expect(upper.format).to.equal('hex');
  const alpha = await fixture<LyraColorPicker>(html`<lr-color-picker format="rgba" opacity value="#ff0000"></lr-color-picker>`);
  await alpha.updateComplete;
  expect(alpha.format).to.equal('rgb');
  expect(alpha.value).to.match(/^rgba\(/);
  (alpha as unknown as { format: string }).format = 'bogus';
  expect(alpha.format).to.equal('hex');
});

it('steps the colour handles by ten with PageUp and PageDown', async () => {
  const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline opacity value="hsva(100, 50%, 50%, 0.5)"></lr-color-picker>`);
  const hue = part(picker, 'hue-slider-handle');
  press(hue, 'PageUp');
  await picker.updateComplete;
  expect(hue.getAttribute('aria-valuenow')).to.equal('110');
  press(hue, 'PageDown');
  await picker.updateComplete;
  expect(hue.getAttribute('aria-valuenow')).to.equal('100');
  press(part(picker, 'grid-handle'), 'PageUp');
  expect(picker.getFormattedValue('hsv')).to.equal('hsv(100, 50%, 60%)');
  const opacity = part(picker, 'opacity-slider-handle');
  press(opacity, 'PageUp');
  await picker.updateComplete;
  expect(opacity.getAttribute('aria-valuenow')).to.equal('60');
});

it('paints no pointer affordance on its sliders while disabled or readonly', async () => {
  const outlineOnHover = async (attribute: string): Promise<string> => {
    const picker = await fixture<LyraColorPicker>(`<lr-color-picker data-lr-theme-scope inline ${attribute} value="#ff0000" style="--lr-transition-fast: 0s"></lr-color-picker>`);
    const slider = part(picker, 'hue-slider');
    try {
      await hoverUntilMatched(slider, 'the pointer never hovered the slider');
      await settlePointer();
      return getComputedStyle(slider).outlineStyle;
    } finally {
      await resetMouse();
    }
  };
  expect(await outlineOnHover('')).to.equal('solid');
  expect(await outlineOnHover('disabled')).to.equal('none');
  expect(await outlineOnHover('readonly')).to.equal('none');
});

for (const attribute of ['disabled', 'readonly']) {
  it(`paints no hover edge on a ${attribute} trigger`, async () => {
    const picker = await fixture<LyraColorPicker>(
      `<lr-color-picker ${attribute} value="#336699" style="--lr-color-picker-hover-border-color: rgb(250, 0, 0)"></lr-color-picker>`,
    );
    const trigger = part(picker, 'trigger');
    try {
      await hoverUntilMatched(trigger, 'the pointer never hovered the trigger');
      await settlePointer();
      expect(getComputedStyle(trigger).borderTopColor).to.not.equal('rgb(250, 0, 0)');
    } finally {
      await resetMouse();
    }
  });
}

describe('color picker panel rendering and palette paint', () => {
  const palette = [
    { color: '#ff0000', label: 'Red' },
    { color: '#00ff00', label: 'Green', disabled: true },
  ];

  it('commits a clicked swatch through the delegated palette listener and marks it with a check icon', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#0000ff" .swatches=${palette}></lr-color-picker>`);
    const events = changes(picker);
    expect(picker.shadowRoot!.querySelectorAll('[part~="swatch-check"]').length).to.equal(0);
    const red = picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"][data-index="0"]')!;
    red.click();
    await picker.updateComplete;
    expect(picker.value).to.equal('#ff0000');
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    const check = red.querySelector('[part~="swatch-check"]');
    expect(check?.getAttribute('aria-hidden')).to.equal('true');
    expect(check?.querySelector('svg') != null).to.equal(true);
    part(picker, 'swatches').click();
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"][data-index="1"]')!.click();
    expect(picker.value).to.equal('#ff0000');
  });

  it('dims a disabled swatch with the shared disabled opacity token', async () => {
    const picker = await fixture<LyraColorPicker>(
      html`<lr-color-picker inline style="--lr-opacity-disabled: 0.3" .swatches=${palette}></lr-color-picker>`,
    );
    const green = picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"][data-index="1"]')!;
    expect(getComputedStyle(green).opacity).to.equal('0.3');
  });
});

describe('color picker readonly, reset and naming boundaries', () => {
  it('tracks runtime readonly changes on the palette swatches', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00"></lr-color-picker>`);
    const disabledStates = (): boolean[] => [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')].map((swatch) => swatch.disabled);
    expect(disabledStates()).to.deep.equal([false, false]);
    picker.readonly = true;
    await picker.updateComplete;
    expect(disabledStates()).to.deep.equal([true, true]);
    picker.readonly = false;
    await picker.updateComplete;
    expect(disabledStates()).to.deep.equal([false, false]);
  });

  it('revalidates silently when readonly is removed from an empty required picker', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker required readonly label="Accent"></lr-color-picker>`);
    const events: string[] = [];
    for (const name of ['invalid', 'lr-invalid']) picker.addEventListener(name, () => events.push(name));
    expect(picker.validity.valueMissing).to.equal(false);
    picker.readonly = false;
    await picker.updateComplete;
    expect(picker.validity.valueMissing).to.equal(true);
    expect(picker.matches(':state(invalid)')).to.equal(true);
    expect(events).to.deep.equal([]);
  });

  it('keeps the format toggle inert while readonly', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline readonly value="#ff0000"></lr-color-picker>`);
    const toggle = part<HTMLButtonElement>(picker, 'format-button');
    expect(toggle.disabled).to.equal(true);
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await picker.updateComplete;
    expect(picker.format).to.equal('hex');
    expect(picker.value).to.equal('#ff0000');
    picker.readonly = false;
    await picker.updateComplete;
    expect(toggle.disabled).to.equal(false);
    toggle.click();
    await picker.updateComplete;
    expect(picker.format).to.equal('rgb');
  });

  it('returns the working colour to black when a form resets it to an empty default', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-color-picker name="accent"></lr-color-picker></form>`);
    const picker = form.querySelector('lr-color-picker')!;
    picker.value = '#ff0000';
    await picker.updateComplete;
    expect(picker.getFormattedValue()).to.equal('#ff0000');
    form.reset();
    await picker.updateComplete;
    expect(picker.value).to.equal('');
    expect(picker.getFormattedValue()).to.equal('#000000');
    picker.value = 'not-a-colour';
    await picker.updateComplete;
    expect(picker.getFormattedValue(), 'a non-colour sentinel keeps the working colour').to.equal('#000000');
  });

  it('keeps the visible label as the panel name under a whitespace-only aria-label', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" aria-label="   "></lr-color-picker>`);
    const label = part(picker, 'form-control-label');
    const panel = part(picker, 'panel');
    expect(panel.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-labelledby')).to.equal(label.id);
    picker.setAttribute('aria-label', 'Brand colour');
    await picker.updateComplete;
    expect(panel.getAttribute('aria-label')).to.equal('Brand colour');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('does not commit a held slider key after a programmatic value write', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#336699"></lr-color-picker>`);
    const hue = part(picker, 'hue-slider-handle');
    const events = changes(picker);
    hue.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
    expect(events).to.deep.equal(['input', 'lr-input']);
    picker.value = '#00ff00';
    hue.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true, composed: true }));
    await picker.updateComplete;
    expect(events).to.deep.equal(['input', 'lr-input']);
    expect(picker.value).to.equal('#00ff00');
  });

  it('clears keyboard drag state, refreshes EyeDropper availability, and re-projects swatches across document adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#336699" swatches="#ff0000; #00ff00"></lr-color-picker>`);
    await picker.updateComplete;
    const hue = part(picker, 'hue-slider-handle');
    const events = changes(picker);
    hue.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
    expect(events).to.deep.equal(['input', 'lr-input']);
    const targetWindow = frame.contentWindow! as Window & { EyeDropper?: unknown };
    const hadMainEyeDropper = 'EyeDropper' in window;
    if (hadMainEyeDropper) Reflect.deleteProperty(targetWindow, 'EyeDropper');
    else targetWindow.EyeDropper = class {};
    const priv = picker as unknown as {
      hasEyeDropper: boolean;
      swatchDocument?: Document;
      normalizedSwatches(): readonly unknown[];
    };
    const beforeSwatches = priv.normalizedSwatches();
    const doc = frame.contentDocument!;
    doc.body.append(picker);
    await picker.updateComplete;
    // Keyup arriving after adoption must not commit a stale pre-adoption keyboard transaction.
    part(picker, 'hue-slider-handle').dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true, composed: true }));
    expect(events).to.deep.equal(['input', 'lr-input']);
    expect(priv.hasEyeDropper).to.equal(!hadMainEyeDropper);
    expect(priv.normalizedSwatches()).to.not.equal(beforeSwatches);
    expect(priv.swatchDocument === doc, 'swatches resolve in the adopted document').to.equal(true);
  });
});

describe('color picker draft, dirty, validity and gesture boundaries', () => {
  const reject = async (picker: LyraColorPicker, text = '#12x'): Promise<HTMLInputElement> => {
    const input = part<HTMLInputElement>(picker, 'input');
    input.value = text;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await picker.updateComplete;
    expect(input.hasAttribute('data-rejected')).to.equal(true);
    return input;
  };

  it('drops a rejected draft when a value, swatch or format change supersedes it', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#00ff00"></lr-color-picker>`);
    let input = await reject(picker);
    picker.value = '#0000ff';
    await picker.updateComplete;
    expect(input.value).to.equal('#0000ff');
    expect(input.hasAttribute('data-rejected')).to.equal(false);
    expect(input.getAttribute('aria-invalid')).to.equal('false');

    input = await reject(picker);
    part<HTMLButtonElement>(picker, 'swatch').click();
    await picker.updateComplete;
    expect(picker.value).to.equal('#00ff00');
    expect(input.value).to.equal('#00ff00');
    expect(input.hasAttribute('data-rejected')).to.equal(false);

    input = await reject(picker);
    picker.format = 'rgb';
    await picker.updateComplete;
    expect(input.value).to.equal(picker.getFormattedValue('rgb'));
    expect(input.hasAttribute('data-rejected')).to.equal(false);
  });

  it('lets the first Escape after reopening close the panel instead of clearing a stale rejection', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker label="Accent" value="#ff0000"></lr-color-picker>`);
    picker.open = true;
    await picker.updateComplete;
    await reject(picker);
    picker.open = false;
    await picker.updateComplete;
    picker.open = true;
    await picker.updateComplete;
    const input = part<HTMLInputElement>(picker, 'input');
    expect(input.value).to.equal('#ff0000');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(escape);
    await picker.updateComplete;
    expect(picker.open).to.equal(false);
  });

  it('keeps a canonicalized pristine value following its default attribute and reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-color-picker name="c" value="RED"></lr-color-picker></form>`);
    const picker = form.querySelector<LyraColorPicker>('lr-color-picker')!;
    await picker.updateComplete;
    expect(picker.value).to.equal('#ff0000');
    picker.setAttribute('value', '#00F');
    await picker.updateComplete;
    expect(picker.value).to.equal('#0000ff');
    form.reset();
    await picker.updateComplete;
    expect(picker.value).to.equal('#0000ff');
    picker.defaultValue = '#0f0';
    await picker.updateComplete;
    expect(picker.value).to.equal('#00ff00');
  });

  it('reports aria-invalid after a failed submission and follows readonly in the same render', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-color-picker label="Accent" required></lr-color-picker></form>`);
    const picker = form.querySelector<LyraColorPicker>('lr-color-picker')!;
    picker.value = '';
    await picker.updateComplete;
    const trigger = part(picker, 'trigger');
    expect(trigger.getAttribute('aria-invalid')).to.equal('false');
    form.addEventListener('submit', (event) => event.preventDefault());
    form.requestSubmit();
    await picker.updateComplete;
    expect(picker.matches(':state(user-invalid)')).to.equal(true);
    expect(trigger.getAttribute('aria-invalid')).to.equal('true');
    picker.readonly = true;
    expect(picker.hasAttribute('readonly')).to.equal(true);
    expect(picker.validity.valid).to.equal(true);
    await picker.updateComplete;
    expect(trigger.getAttribute('aria-invalid')).to.equal('false');
    picker.readonly = false;
    await picker.updateComplete;
    expect(trigger.getAttribute('aria-invalid')).to.equal('true');
  });

  it('refuses interaction in the same task an ancestor fieldset disables it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-color-picker inline value="#ff0000"></lr-color-picker><lr-color-picker value="#ff0000"></lr-color-picker>
    </fieldset>`);
    const [inline, popup] = [...fieldset.querySelectorAll<LyraColorPicker>('lr-color-picker')];
    await inline!.updateComplete;
    const events = changes(inline!);
    const handle = part(inline!, 'hue-slider');
    fieldset.disabled = true;
    press(handle, 'ArrowRight');
    popup!.show();
    expect(inline!.value).to.equal('#ff0000');
    expect(events).to.deep.equal([]);
    expect(popup!.open).to.equal(false);
  });

  it('keeps swatch focus on the origin when the change request is vetoed', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00"></lr-color-picker>`);
    picker.addEventListener('lr-change-request', (event) => event.preventDefault());
    const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
    radios[0]!.focus();
    press(radios[0]!, 'ArrowRight');
    expect(picker.value).to.equal('#ff0000');
    expect(picker.shadowRoot!.activeElement === radios[0]).to.equal(true);
  });

  for (const name of ['lr-change-request', 'lr-input'] as const) {
    it(`moves swatch focus to the swatch an ${name} listener selects instead`, async () => {
      const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00;#0000ff"></lr-color-picker>`);
      picker.addEventListener(name, () => { picker.value = '#0000ff'; }, { once: true });
      const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
      radios[0]!.focus();
      press(radios[0]!, 'ArrowRight');
      expect(radios.findIndex((radio) => radio === picker.shadowRoot!.activeElement)).to.equal(2);
      await picker.updateComplete;
      expect(picker.value).to.equal('#0000ff');
      expect(radios[2]!.tabIndex, 'focus sits on the tab stop').to.equal(0);
    });
  }

  it('moves swatch focus to black when a listener clears the value', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00;#000000"></lr-color-picker>`);
    picker.addEventListener('lr-change', () => { picker.value = ''; }, { once: true });
    const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
    radios[0]!.focus();
    press(radios[0]!, 'ArrowRight');
    expect(radios.findIndex((radio) => radio === picker.shadowRoot!.activeElement)).to.equal(2);
    await picker.updateComplete;
    expect([picker.value, radios[2]!.tabIndex]).to.deep.equal(['', 0]);
  });

  for (const state of ['disabled', 'readonly'] as const) {
    it(`leaves swatch focus alone when a listener makes the picker ${state}`, async () => {
      const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00"></lr-color-picker>`);
      picker.addEventListener('lr-input', () => { picker[state] = true; }, { once: true });
      const radios = [...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
      radios[0]!.focus();
      press(radios[0]!, 'ArrowRight');
      expect(picker.value).to.equal('#00ff00');
      expect(radios[1] === picker.shadowRoot!.activeElement).to.equal(false);
    });
  }

  for (const action of ['value', 'swatch'] as const) {
    it(`discards a half-typed draft when the current colour is chosen again through its ${action}`, async () => {
      const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000" swatches="#ff0000;#00ff00"></lr-color-picker>`);
      const field = part<HTMLInputElement>(picker, 'input');
      field.value = '#12';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await picker.updateComplete;
      expect(field.value).to.equal('#12');
      if (action === 'value') picker.value = '#ff0000';
      else part<HTMLButtonElement>(picker, 'swatch').click();
      await picker.updateComplete;
      expect(field.value).to.equal('#ff0000');
    });
  }

  it('commits no change when an input listener replaces the value during the final pointer move', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000"></lr-color-picker>`);
    const slider = part(picker, 'hue-slider');
    const rect = slider.getBoundingClientRect();
    slider.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, pointerId: 91, clientX: rect.left + rect.width * 0.25, clientY: rect.top,
    }));
    await picker.updateComplete;
    const events = changes(picker);
    picker.addEventListener('input', () => { picker.value = '#00ff00'; }, { once: true });
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 91, clientX: rect.left + rect.width * 0.75, clientY: rect.top }));
    await picker.updateComplete;
    expect(picker.value).to.equal('#00ff00');
    expect(events.filter((name) => name === 'change' || name === 'lr-change')).to.deep.equal([]);
  });

  it('relabels palette swatches when the active locale catalog is registered later', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div lang="en-x-cpswatch"><lr-color-picker inline swatches="#ff0000"></lr-color-picker></div>`);
    const picker = wrapper.querySelector<LyraColorPicker>('lr-color-picker')!;
    await picker.updateComplete;
    const swatch = (): string | null => part(picker, 'swatch').getAttribute('aria-label');
    const before = swatch();
    registerLyraLocaleDelta('en-x-cpswatch', 'en', { colorPickerSwatch: 'Pick {color}' });
    await picker.updateComplete;
    expect(before).to.not.equal('Pick #ff0000');
    expect(swatch()).to.equal('Pick #ff0000');
  });

  it('returns an inline panel to flow when inline and open change in the same update', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker label="Accent" value="#ff0000"></lr-color-picker>`);
    picker.open = true;
    await picker.updateComplete;
    const panel = part(picker, 'panel');
    await waitUntil(() => panel.style.position !== '', 'the popup panel was never positioned');
    picker.inline = true;
    picker.open = false;
    await picker.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(panel.style.position).to.equal('');
    expect(panel.hasAttribute('data-lr-top-layer')).to.equal(false);
    expect(['static', 'relative']).to.include(getComputedStyle(panel).position);
  });

  it('supports label-display="hidden" while keeping the trigger accessible name intact', async () => {
    const picker = await fixture<LyraColorPicker>(html`<lr-color-picker label="Accent" label-display="hidden"></lr-color-picker>`);
    await picker.updateComplete;
    expect(picker.labelDisplay).to.equal('hidden');
    expect(picker.getAttribute('label-display')).to.equal('hidden');
    const label = part(picker, 'form-control-label');
    const trigger = part(picker, 'trigger');
    expect(trigger.getAttribute('aria-labelledby')).to.equal(label.id);
    const box = label.getBoundingClientRect();
    expect(box.width).to.be.at.most(1);
    expect(box.height).to.be.at.most(1);
  });

  it('does not steal focus on programmatic, listener-redirected, or disabled close, while closing from inside the panel restores trigger focus', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-color-picker label="Accent" value="#ff0000"></lr-color-picker>
      <button id="external-btn" type="button">Outside</button>
    </div>`);
    const picker = wrapper.querySelector<LyraColorPicker>('lr-color-picker')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#external-btn')!;
    const trigger = part<HTMLButtonElement>(picker, 'trigger');
    const panel = part(picker, 'panel');
    const openAndSettle = async (): Promise<void> => {
      const afterShow = oneEvent(picker, 'lr-after-show');
      picker.open = true;
      await afterShow;
    };

    // Programmatic hide when focus is on an external control keeps focus on the external control.
    await openAndSettle();
    outside.focus();
    expect(document.activeElement === outside).to.equal(true);
    picker.hide();
    await picker.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    // Programmatic hide while focus sits on document.body does not jump focus to the trigger.
    outside.blur();
    await openAndSettle();
    outside.focus();
    outside.blur();
    picker.hide();
    await picker.updateComplete;
    expect(picker.shadowRoot!.activeElement === null).to.equal(true);

    // An lr-hide listener moving focus to an external button is respected.
    await openAndSettle();
    const input = part<HTMLInputElement>(picker, 'input');
    input.focus();
    expect(panel.contains(picker.shadowRoot!.activeElement)).to.equal(true);
    picker.addEventListener('lr-hide', () => { outside.focus(); }, { once: true });
    picker.hide();
    await picker.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    // Disabling while open keeps external focus untouched.
    await openAndSettle();
    outside.focus();
    picker.disabled = true;
    await picker.updateComplete;
    expect(picker.open).to.equal(false);
    expect(document.activeElement === outside).to.equal(true);
    picker.disabled = false;
    await picker.updateComplete;

    // Closing while focus resides inside the panel still returns focus to the trigger.
    await openAndSettle();
    part<HTMLInputElement>(picker, 'input').focus();
    picker.hide();
    await picker.updateComplete;
    expect(picker.shadowRoot!.activeElement === trigger).to.equal(true);
  });
});
