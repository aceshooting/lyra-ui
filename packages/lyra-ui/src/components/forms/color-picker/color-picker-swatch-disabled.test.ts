import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-color-picker', 'default-value');

const part = (el: LyraColorPicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement;

const parts = (el: LyraColorPicker, name: string): HTMLElement[] =>
  Array.from(
    el.shadowRoot!.querySelectorAll(`[part~="${name}"]`)
  ) as HTMLElement[];

const count = (el: LyraColorPicker, name: string): number =>
  el.shadowRoot!.querySelectorAll(`[part~="${name}"]`).length;

describe('per-swatch disabled', () => {
  const withDisabled = [
    { color: '#ff0000', label: 'Red' },
    { color: '#00ff00', label: 'Green', disabled: true },
    { color: '#0000ff', label: 'Blue' },
  ];

  it('renders a genuinely disabled swatch and leaves an ordinary one unset (unset-regression)', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(swatches[0]!.disabled, 'an ordinary swatch is not disabled').to.equal(false);
    expect(swatches[1]!.disabled).to.equal(true);
    expect(swatches[2]!.disabled).to.equal(false);
  });

  it('a click on a disabled swatch commits nothing', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-change', () => (fired = true));
    (parts(el, 'swatch')[1] as HTMLButtonElement).click();
    await el.updateComplete;
    expect(fired).to.equal(false);
    expect(el.value).to.not.equal('#00ff00');
  });

  it('waits for a newly enabled swatch to render before selecting it with an arrow key', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline value="#ff0000"
      .swatches=${withDisabled}></lr-color-picker>`);
    const requests: string[] = [];
    el.addEventListener('lr-change-request', (event) => requests.push(event.detail.value));
    const first = parts(el, 'swatch')[0]!;
    await focusByKeyboard(first);
    el.swatches = withDisabled.map((entry) => ({ ...entry, disabled: false }));
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(requests).to.deep.equal([]);
    expect(el.value).to.equal('#ff0000');
    expect(el.shadowRoot!.activeElement === first).to.equal(true);

    await el.updateComplete;
    await sendKeys({ press: 'ArrowRight' });
    expect(requests).to.deep.equal(['#00ff00']);
    expect(el.value).to.equal('#00ff00');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('1');
  });

  it('leaves the other swatches pickable while one entry is disabled', async () => {
    const el = (await fixture(html`<lr-color-picker inline .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    const changed = oneEvent(el, 'lr-change');
    (parts(el, 'swatch')[0] as HTMLButtonElement).click();
    await changed;
    await el.updateComplete;
    expect(el.value.toLowerCase()).to.equal('#ff0000');
  });

  it('keeps a swatch whose disabled is not a boolean, omitting the field (fails open, like an absent disabled)', async () => {
    const el = (await fixture(html`<lr-color-picker inline></lr-color-picker>`)) as LyraColorPicker;
    el.swatches = [
      { color: '#ff0000', label: 'Red', disabled: 'yes' },
      { color: '#00ff00', label: 'Green' },
    ] as unknown as typeof el.swatches;
    await el.updateComplete;
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(swatches.map((swatch) => swatch.getAttribute('aria-label'))).to.deep.equal(['Red', 'Green']);
    expect(swatches.map((swatch) => swatch.disabled)).to.deep.equal([false, false]);
  });

  it('never invokes an accessor-backed swatch disabled, and never treats it as disabled', async () => {
    let reads = 0;
    const hostile: Record<string, unknown> = { color: '#ff0000', label: 'Red' };
    Object.defineProperty(hostile, 'disabled', {
      enumerable: true,
      get() {
        reads += 1;
        return true;
      },
    });
    const el = (await fixture(html`<lr-color-picker inline></lr-color-picker>`)) as LyraColorPicker;
    el.swatches = [hostile, { color: '#00ff00', label: 'Green' }] as unknown as typeof el.swatches;
    await el.updateComplete;

    expect(reads, 'the getter is never invoked').to.equal(0);
    const swatches = parts(el, 'swatch') as HTMLButtonElement[];
    expect(
      swatches.map((swatch) => swatch.disabled),
      'the entry survives as an ordinary, non-disabled swatch',
    ).to.deep.equal([false, false]);
  });

  it('is accessible with a mix of enabled and disabled swatches', async () => {
    const el = (await fixture(html`<lr-color-picker .swatches=${withDisabled}></lr-color-picker>`)) as LyraColorPicker;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// This control inherits the shared `FormAssociated` guard rather than overriding updateValidity(),
// so the bar arrives for free -- these lock that in, since a future override would silently drop it.
describe("lr-color-picker barred from constraint validation", () => {
  it("reports no violation while disabled, and restores it on re-enable", async () => {
    const el = (await fixture(
      html`<lr-color-picker required disabled></lr-color-picker>`
    )) as LyraColorPicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing while disabled").to.be.false;
    expect(el.validationMessage, "no message while disabled").to.equal("");

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing once enabled").to.be.true;
  });

  it("reports no violation inside a disabled fieldset", async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-color-picker required></lr-color-picker>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-color-picker") as LyraColorPicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing inside a disabled fieldset")
      .to.be.false;
    expect(el.checkValidity(), "checkValidity() inside a disabled fieldset").to
      .be.true;
  });
});

describe('readonly', () => {
  it('defaults to false and leaves the value field editable (unset-regression)', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent"></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.readonly).to.be.false;
    el.open = true;
    await el.updateComplete;
    const field = part(el, 'input') as HTMLInputElement;
    expect(field.readOnly).to.be.false;
  });

  it('reflects to the value field, blocks committing an edit, and keeps the control focusable', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent" value="#ff0000" readonly></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.readonly).to.be.true;
    expect(el.hasAttribute('readonly')).to.be.true;
    el.inline = true;
    await el.updateComplete;
    const field = part(el, 'input') as HTMLInputElement;
    expect(field.readOnly, 'native input carries readonly').to.be.true;
    expect(field.disabled, 'readonly must not also disable the field').to.be.false;

    field.value = '#00ff00';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.value, 'a field change must not commit while readonly').to.equal('#ff0000');

    el.focus();
    expect(
      el.shadowRoot!.activeElement,
      'readonly must not remove the control from focus'
    ).to.not.equal(null);
  });

  it('blocks a swatch click from committing a new value', async () => {
    const el = (await fixture(html`
      <lr-color-picker
        label="Accent"
        value="#ff0000"
        readonly
        inline
        .swatches=${['#00ff00']}
      ></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    const swatch = part(el, 'swatch') as HTMLButtonElement;
    swatch.click();
    await el.updateComplete;
    expect(el.value, 'clicking a swatch must not commit while readonly').to.equal('#ff0000');
  });

  it('never opens the popup panel while readonly, matching disabled', async () => {
    const el = (await fixture(
      html`<lr-color-picker label="Accent" readonly></lr-color-picker>`
    )) as LyraColorPicker;
    el.show();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });

  it('still submits the current value with the form', async () => {
    const form = (await fixture(html`
      <form>
        <lr-color-picker name="accent" label="Accent" value="#ff0000" readonly></lr-color-picker>
      </form>
    `)) as HTMLFormElement;
    const data = new FormData(form);
    expect(data.get('accent')).to.equal('#ff0000');
  });

  it('bars constraint validation exactly like disabled, and republishes it once unset', async () => {
    const el = (await fixture(
      html`<lr-color-picker required label="Accent"></lr-color-picker>`
    )) as LyraColorPicker;
    expect(el.validity.valueMissing, 'required and empty').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'readonly + required must not report valueMissing').to.be
      .false;
    expect(el.matches(':state(invalid)'), 'readonly must not be :state(invalid)').to.be.false;

    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 're-enabled').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;
  });
});

describe('swatch icon', () => {
  it('renders no swatch-icon part when a swatch carries no icon (unset-regression)', async () => {
    const el = (await fixture(html`
      <lr-color-picker label="Accent" inline .swatches=${['#ff0000']}></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    expect(count(el, 'swatch-icon')).to.equal(0);
  });

  it('renders an inert, aria-hidden swatch-icon for a swatch entry with an icon', async () => {
    const el = (await fixture(html`
      <lr-color-picker
        label="Accent"
        inline
        .swatches=${[{ color: '#ff0000', label: 'Red', icon: '★' }]}
      ></lr-color-picker>
    `)) as LyraColorPicker;
    await el.updateComplete;
    const icon = part(el, 'swatch-icon');
    expect(icon, 'swatch-icon part renders').to.exist;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.hasAttribute('inert')).to.be.true;
    expect(icon.textContent).to.equal('★');
  });
});

describe('lr-color-picker lr-change-request', () => {
  it('sends one request per keyboard pick from the host, and a veto keeps the colour', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#ff0000"
      swatches="#ff0000;#00ff00;#0000ff"></lr-color-picker>`);
    const seen: string[] = [];
    const onDocument = (event: Event): void => {
      seen.push(`${event.target === el ? 'host' : 'other'}:${(event as CustomEvent<{ value: string }>).detail.value}`);
    };
    let veto = true;
    el.addEventListener('lr-change-request', (event) => {
      if (veto) event.preventDefault();
    });
    const changes: string[] = [];
    el.addEventListener('lr-change', (event) => changes.push(event.detail.value));
    document.addEventListener('lr-change-request', onDocument);
    try {
      await focusByKeyboard(parts(el, 'swatch')[0]!);
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.value).to.equal('#ff0000');
      expect(changes).to.deep.equal([]);
      expect(seen).to.deep.equal(['host:#00ff00']);

      veto = false;
      await focusByKeyboard(parts(el, 'swatch')[0]!);
      await sendKeys({ press: 'ArrowRight' });
      await el.updateComplete;
      expect(el.value).to.equal('#00ff00');
      expect(changes).to.deep.equal(['#00ff00']);
      expect(seen).to.deep.equal(['host:#00ff00', 'host:#00ff00']);
    } finally {
      document.removeEventListener('lr-change-request', onDocument);
    }
  });
});

it('dims only an unavailable swatch, not those of a readonly or disabled picker', async () => {
  const swatches = [{ color: '#ff0000', label: 'Red' }, { color: '#00ff00', label: 'Green', disabled: true }];
  for (const [state, dimmed] of [['readonly', true], ['disabled', false]] as const) {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline ?readonly=${state === 'readonly'} ?disabled=${state === 'disabled'} .swatches=${swatches}></lr-color-picker>`);
    const opacity = parts(el, 'swatch').map(swatch => Number(getComputedStyle(swatch).opacity));
    expect(opacity[0], state).to.equal(1);
    expect(opacity[1]! < 1, state).to.equal(dimmed);
  }
});
