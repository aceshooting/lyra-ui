import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, nextFrame, waitUntil } from '@open-wc/testing';
import { manyEmojis } from '../emoji-picker-fixtures.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../wtr-focus.js';

interface ValueHost extends HTMLElement {
  value: string;
  checked: boolean;
  updateComplete: Promise<boolean>;
}

describe('hydrated forms', () => {
  async function hydratedEmojiPicker() {
    const groups = manyEmojis(320);
    const panel = await ssrFixture<HTMLDivElement>(
      html`<div hidden><lr-emoji-picker .groups=${groups}></lr-emoji-picker></div>`,
      { skipClientRenderComparison: 'Declarative virtual rows overscan beyond the client-only row pool.' },
    );
    const picker = panel.querySelector('lr-emoji-picker')!;
    const columns = () => picker.shadowRoot!.querySelector('[part="virtual-items"]')!.childElementCount;
    panel.style.width = '320px';
    panel.hidden = false;
    await waitUntil(() => columns() > 1, 'grid uses the available width');
    const grid = picker.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
    const focusedIndex = () => picker.shadowRoot!.activeElement?.getAttribute('data-index');
    return { groups, panel, picker, columns, grid, focusedIndex };
  }

  it('lr-emoji-picker reflows hydrated rows on resize and keeps focus as the window changes', async () => {
    const { groups, panel, picker, columns, grid, focusedIndex } = await hydratedEmojiPicker();
    const narrow = columns();
    panel.style.width = '600px';
    await waitUntil(() => columns() > narrow, 'wider grid fits more options per row');
    picker.style.setProperty('--lr-emoji-picker-item-size', '120px');
    await waitUntil(() => columns() < narrow, 'larger options fit fewer per row');
    expect(columns()).to.be.greaterThan(1);

    await focusByKeyboard(picker.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!);
    expect(focusedIndex()).to.equal('0');
    const group = groups[0]!;
    picker.groups = [{ ...group, emojis: [...group.emojis].reverse() }];
    await waitUntil(() => grid.querySelector('[data-index="319"]') !== null && !grid.querySelector('[data-index="0"]'),
      'the viewport follows the moved emoji');
    expect(focusedIndex()).to.equal('319');
    expect(grid.scrollTop).to.be.greaterThan(0);
    grid.scrollTop = 0;
    await waitUntil(() => grid.querySelector('[data-index="0"]') !== null, 'the first row is visible again');
    expect(focusedIndex()).to.equal('319');
    expect(grid.scrollTop).to.equal(0);
  });

  it('lr-emoji-picker honors a scroll between revealing a moved emoji and restoring its focus', async () => {
    const { groups, picker, grid, focusedIndex } = await hydratedEmojiPicker();
    await focusByKeyboard(grid.querySelector<HTMLButtonElement>('[data-index="0"]')!);
    expect(focusedIndex()).to.equal('0');

    const group = groups[0]!;
    picker.groups = [{ ...group, emojis: [...group.emojis].reverse() }];
    await picker.updateComplete;
    // The grid has revealed the new position. Its button arrives with the next window.
    expect(grid.scrollTop).to.be.greaterThan(0);
    expect(grid.querySelector('[data-index="319"]') !== null).to.equal(false);
    grid.scrollTop = 0;
    await waitUntil(() => focusedIndex() === '319', 'the moved emoji regains focus');
    await nextFrame();
    await nextFrame();
    expect(grid.scrollTop).to.equal(0);
    expect(grid.querySelector('[data-index="0"]') !== null).to.equal(true);
    expect(focusedIndex()).to.equal('319');
  });

  it('lr-input keeps its server value and edits it after hydration', async () => {
    const form = await ssrFixture<HTMLFormElement>(html`<form>
      <lr-input name="city" value="Beirut" label="City" hint="Where you live"></lr-input>
    </form>`);
    const input = form.querySelector<ValueHost>('lr-input')!;
    const native = input.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(native.value).to.equal('Beirut');
    expect(new FormData(form).get('city')).to.equal('Beirut');
    await focusByKeyboard(native);
    await sendKeys({ press: 'End' });
    await sendKeys({ type: ' Nord' });
    await input.updateComplete;
    expect(input.value).to.equal('Beirut Nord');
    expect(new FormData(form).get('city')).to.equal('Beirut Nord');
  });

  it('lr-textarea serves value-based direction and retains it through hydration', async () => {
    const template = html`<lr-textarea dir="auto" value="مرحبا"></lr-textarea>`;
    const served = await ssrStaticDocument(template);
    expect(served.querySelector('lr-textarea')!.shadowRoot!.querySelector('textarea')!.dir).to.equal('auto');
    const host = await ssrFixture<ValueHost>(template);
    const native = host.shadowRoot!.querySelector('textarea')!;
    expect(getComputedStyle(native).direction).to.equal('rtl');
    host.value = '';
    await host.updateComplete;
    expect(native.hasAttribute('dir')).to.equal(false);
  });

  it('lr-checkbox keeps its server checked state and toggles after hydration', async () => {
    const form = await ssrFixture<HTMLFormElement>(html`<form>
      <lr-checkbox name="terms" value="yes" checked>Accept terms</lr-checkbox>
    </form>`);
    expect(form.querySelector('lr-checkbox')!.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.equal(false);
    const checkbox = form.querySelector<ValueHost>('lr-checkbox')!;
    expect(checkbox.checked).to.equal(true);
    expect(new FormData(form).get('terms')).to.equal('yes');
    checkbox.click();
    await checkbox.updateComplete;
    expect(checkbox.checked).to.equal(false);
    expect(new FormData(form).get('terms')).to.equal(null);
  });
});

/** Whether `host`'s own light-DOM text lays out with a non-empty box (slotted or not). */
function textIsPainted(host: Element): boolean {
  const range = host.ownerDocument.createRange();
  range.selectNodeContents(host);
  const box = range.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

describe('server-rendered choice labels without JavaScript', () => {
  it('lr-checkbox shows its slotted label in the server markup alone', async () => {
    const served = await ssrStaticDocument(html`<form>
      <lr-checkbox name="terms" value="yes">Accept terms</lr-checkbox>
    </form>`);
    const checkbox = served.querySelector('lr-checkbox')!;
    expect(checkbox.matches(':defined')).to.equal(false, 'no definition reaches the static page');
    expect(checkbox.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.equal(false);
    expect(textIsPainted(checkbox)).to.equal(true);
  });

  it('lr-radio shows its label inside a server-rendered lr-radio-group', async () => {
    const served = await ssrStaticDocument(html`<form>
      <lr-radio-group name="plan" label="Plan">
        <lr-radio value="basic">Basic</lr-radio>
        <lr-radio value="pro">Pro</lr-radio>
      </lr-radio-group>
    </form>`);
    const group = served.querySelector('lr-radio-group')!;
    expect(group.shadowRoot).to.not.equal(null);
    const radios = [...served.querySelectorAll('lr-radio')];
    expect(radios.map((radio) => textIsPainted(radio))).to.deep.equal([true, true]);
  });
});

describe('hydrated forms: checkbox label presence', () => {
  it('lr-checkbox keeps the server label wrapper through hydration and collapses an empty one after it', async () => {
    const form = await ssrFixture<HTMLFormElement>(html`<form>
      <lr-checkbox name="terms">Accept terms</lr-checkbox>
      <lr-checkbox name="icon-only" aria-label="Pin"></lr-checkbox>
    </form>`);
    const [labelled, iconOnly] = [...form.querySelectorAll('lr-checkbox')];
    expect(labelled!.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.equal(false);
    expect(iconOnly!.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.equal(true);
  });
});

describe('hydrated forms: switch and submit button', () => {
  it('lr-switch keeps its server state and toggles by keyboard after hydration', async () => {
    const form = await ssrFixture<HTMLFormElement>(html`<form>
      <lr-switch name="alerts" checked>Alerts</lr-switch>
    </form>`);
    const control = form.querySelector<ValueHost>('lr-switch')!;
    expect(control.checked).to.equal(true);
    expect(new FormData(form).get('alerts')).to.equal('on');
    const owner = control.shadowRoot!.querySelector<HTMLElement>('[part~="switch"]')!;
    expect(owner.getAttribute('aria-checked')).to.equal('true');
    expect(control.shadowRoot!.querySelector('[part="label"]')!.hasAttribute('hidden')).to.equal(false);
    await focusByKeyboard(owner);
    await sendKeys({ press: 'Space' });
    await control.updateComplete;
    expect(control.checked).to.equal(false);
    expect(new FormData(form).has('alerts')).to.equal(false);
  });

  it('lr-button submits its owning form with its own entry after hydration', async () => {
    const form = await ssrFixture<HTMLFormElement>(html`<form>
      <lr-button type="submit" name="intent" value="save">Save</lr-button>
    </form>`);
    const submitted = new Promise<string | null>((resolve) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        resolve(new FormData(form, event.submitter).get('intent') as string | null);
      }, { once: true });
    });
    form.querySelector<HTMLElement>('lr-button')!.click();
    expect(await submitted).to.equal('save');
  });
});
