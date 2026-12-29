import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-color-picker.js';
import type { LyraColorPicker } from '../../lr-color-picker.js';

const swatches = (el: LyraColorPicker): HTMLButtonElement[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]'));

describe('color-picker change request', () => {
  it('lets a listener veto or resolve a discrete pick before anything commits', async () => {
    const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#000000"
      swatches="#ff0000;#00ff00;#0000ff"></lr-color-picker>`);
    const log: string[] = [];
    let mode: 'veto' | 'resolve' | 'allow' = 'veto';
    el.addEventListener('lr-change-request', (event) => {
      const { value, previousValue } = event.detail;
      log.push(`request:${value}:${String(previousValue)}:${el.value}:${String(event.cancelable)}`);
      if (mode === 'veto') event.preventDefault();
      if (mode === 'resolve') el.value = '#0000ff';
    });
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => log.push(name));

    swatches(el)[0]!.click();
    await el.updateComplete;
    expect(el.value).to.equal('#000000');
    expect(log).to.deep.equal(['request:#ff0000:#000000:#000000:true']);

    log.length = 0;
    const field = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="input"]')!;
    field.value = '#123456';
    field.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(el.value, 'a vetoed text entry keeps the current value').to.equal('#000000');
    expect(field.value).to.equal('#000000');
    expect(log).to.deep.equal(['request:#123456:#000000:#000000:true']);

    log.length = 0;
    mode = 'resolve';
    swatches(el)[1]!.click();
    await el.updateComplete;
    expect(el.value, 'a listener write wins over the proposal').to.equal('#0000ff');
    expect(log).to.deep.equal(['request:#00ff00:#000000:#000000:true']);

    log.length = 0;
    mode = 'allow';
    swatches(el)[0]!.click();
    await el.updateComplete;
    expect(el.value).to.equal('#ff0000');
    expect(log).to.deep.equal(['request:#ff0000:#0000ff:#0000ff:true', 'input', 'lr-input', 'change', 'lr-change']);

    log.length = 0;
    swatches(el)[0]!.click();
    await el.updateComplete;
    expect(log, 're-picking the current colour proposes nothing').to.deep.equal([]);
  });
});

it('reports no change for a held key whose color a listener replaced', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#ff0000"></lr-color-picker>`);
  const handle = el.shadowRoot!.querySelector<HTMLElement>('[part~="hue-slider-handle"]')!;
  const press = (type: string): boolean => handle.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight', bubbles: true, cancelable: true }));
  const changes: string[] = [];
  el.addEventListener('change', () => changes.push(el.value));
  el.addEventListener('input', () => { el.value = '#0000ff'; }, { once: true });
  handle.focus();
  press('keydown');
  press('keyup');
  expect(changes).to.deep.equal([]);
  await el.updateComplete;
  press('keydown');
  press('keyup');
  expect(changes.length).to.equal(1);
});

it('ignores a press on a swatch whose palette was replaced, until the new one is shown', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#000000" .swatches=${['#f00', '#0f0']}></lr-color-picker>`);
  const requests: string[] = [];
  el.addEventListener('lr-change-request', (event) => requests.push(event.detail.value));
  const right = (): void => { swatches(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); };
  el.swatches = ['#00f', '#ff0'];
  swatches(el)[0]!.click();
  right();
  expect(requests).to.deep.equal([]);
  await el.updateComplete;
  // The same colors in a new list are what the user sees.
  el.swatches = ['#00f', '#ff0'];
  swatches(el)[0]!.click();
  expect(requests).to.deep.equal(['#0000ff']);
});

it('moves on from a translucent swatch while opacity is off', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#ff0000" swatches="#f00;#00ff0080;#00f"></lr-color-picker>`);
  swatches(el)[0]!.focus();
  for (const value of ['#00ff00', '#0000ff']) {
    el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.value).to.equal(value);
  }
});

it('selects the enabled swatch when a disabled one differs from it only in opacity', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#0000ff" .swatches=${[
    { color: '#0000ff', label: 'Blue' },
    { color: '#ff000080', label: 'Tint', disabled: true },
    { color: '#ff0000', label: 'Red' },
  ]}></lr-color-picker>`);
  const state = (name: string) => swatches(el).map((swatch) => swatch.getAttribute(name));
  swatches(el)[0]!.focus();
  swatches(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(state('aria-checked')).to.deep.equal(['false', 'false', 'true']);
  expect(state('tabindex')).to.deep.equal(['-1', '-1', '0']);
  expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal('Red');
  el.swatches = [{ color: '#ff0000', label: 'Red', disabled: true }, { color: '#00f' }];
  await el.updateComplete;
  expect(state('aria-checked'), 'the only match, though disabled').to.deep.equal(['true', 'false']);
});

it('checks the swatch that was picked among several enabled ones of the same color', async () => {
  const palette = () => [{ color: '#0000ff', label: 'Blue' }, { color: '#ff000080', label: 'Tint' }, { color: '#ff0000', label: 'Red' }];
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#0000ff" .swatches=${palette()}></lr-color-picker>`);
  const checked = () => swatches(el).findIndex((swatch) => swatch.getAttribute('aria-checked') === 'true' && swatch.tabIndex === 0);
  const press = async (key: string): Promise<unknown[]> => {
    el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    // An application that renders again passes a new list of the same colors.
    el.swatches = palette();
    await el.updateComplete;
    return [checked(), swatches(el).indexOf(el.shadowRoot!.activeElement as HTMLButtonElement)];
  };
  swatches(el)[0]!.focus();
  expect(await press('End')).to.deep.equal([2, 2]);
  expect(await press('ArrowLeft'), 'the same color without a change of value').to.deep.equal([1, 1]);
  el.value = '#0000ff';
  await el.updateComplete;
  expect(checked()).to.equal(0);
});

it('keeps the picked duplicate checked and focused when the next color is refused', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#ff0000"
    swatches="#ff000080;#00ff00;#ff0000"></lr-color-picker>`);
  await focusByKeyboard(swatches(el)[0]!);
  await sendKeys({ press: 'End' });
  await el.updateComplete;
  const selected = () => swatches(el).findIndex(button =>
    button.getAttribute('aria-checked') === 'true' && button.part.contains('swatch-selected') && button.tabIndex === 0);
  expect(selected()).to.equal(2);
  const requests: string[] = [];
  el.addEventListener('lr-change-request', event => {
    requests.push(event.detail.value);
    event.preventDefault();
  });
  await sendKeys({ press: 'ArrowLeft' });
  await el.updateComplete;
  expect(requests).to.deep.equal(['#00ff00']);
  expect([el.value, selected(), el.shadowRoot!.activeElement === swatches(el)[2]]).to.deep.equal(['#ff0000', 2, true]);
});

it('ignores a press that ends after its swatch got another color', async () => {
  const el = await fixture<LyraColorPicker>(html`<lr-color-picker inline label="Accent" value="#000000" swatches="#f00;#0f0"></lr-color-picker>`);
  const down = () => swatches(el)[0]!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  const click = (detail: number) => swatches(el)[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail }));
  down();
  el.swatches = '#00f;#0f0';
  await el.updateComplete;
  click(1);
  expect(el.value).to.equal('#000000');
  down();
  click(1);
  expect(el.value).to.equal('#0000ff');
  el.value = '#000000';
  down();
  el.swatches = '#f00;#0f0';
  await el.updateComplete;
  click(0);
  expect(el.value, 'a click without a pointer').to.equal('#ff0000');
  swatches(el)[0]!.focus();
  await sendKeys({ down: 'Space' });
  el.swatches = '#00f;#0f0';
  await el.updateComplete;
  await sendKeys({ up: 'Space' });
  expect(el.value, 'a held Space').to.equal('#ff0000');
  await sendKeys({ press: 'Space' });
  expect(el.value).to.equal('#0000ff');
});
