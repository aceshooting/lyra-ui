import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-number-input.js';
import '../components/lr-native-time-input.js';
import '../components/lr-textarea.js';
import '../components/lr-checkbox.js';
import '../components/lr-radio.js';
import '../components/lr-radio-button.js';
import '../components/lr-radio-group.js';
import { chooseRadio, setChecked, typeIntoControl } from './index.js';

describe('form interaction drivers', () => {
  it('edits each native control and settles form data, event order and reset defaults', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-input name="person" value="initial"></lr-input>
      <lr-textarea name="notes"></lr-textarea>
      <lr-number-input name="count"></lr-number-input>
      <lr-native-time-input name="time"></lr-native-time-input>
    </form>`);
    const inputs = [
      { control: form.querySelector('lr-input')!, text: 'Ada' },
      { control: form.querySelector('lr-textarea')!, text: 'A\nB' },
      { control: form.querySelector('lr-number-input')!, text: '12' },
      { control: form.querySelector('lr-native-time-input')!, text: '13:45' },
    ];
    for (const { control, text } of inputs) {
      const events: string[] = [];
      for (const name of ['beforeinput', 'input', 'lr-input', 'change', 'lr-change']) {
        control.addEventListener(name, () => { events.push(name); });
      }
      await typeIntoControl(control, text);
      await typeIntoControl(control, text);
      expect(control.value).to.equal(text);
      expect(new FormData(form).get(control.name)).to.equal(text);
      expect(events).to.deep.equal(['beforeinput', 'input', 'lr-input', 'change', 'lr-change']);
    }
    form.reset();
    expect(inputs.map(({ control }) => control.value)).to.deep.equal(['initial', '', '', '']);
  });

  it('respects beforeinput and commit vetoes, and listener replacements before or during editing', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-input']>(html`<lr-input value="original"></lr-input>`);
    let changes = 0;
    el.addEventListener('lr-change', () => { changes++; });
    el.addEventListener('beforeinput', event => event.preventDefault(), { once: true });
    await typeIntoControl(el, 'first');
    expect(el.value).to.equal('original');
    el.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
    await typeIntoControl(el, 'second');
    expect(el.value).to.equal('original');
    el.addEventListener('beforeinput', () => { el.value = 'owner'; }, { once: true });
    await typeIntoControl(el, 'third');
    expect(el.value).to.equal('owner');
    el.addEventListener('lr-input', () => { el.value = 'canonical'; }, { once: true });
    await typeIntoControl(el, 'fourth');
    expect(el.value).to.equal('canonical');
    expect(changes).to.equal(0);
    el.readonly = true;
    let refused = false;
    try { await typeIntoControl(el, 'readonly'); } catch { refused = true; }
    expect(refused).to.be.true;
  });

  it('selects an available owned radio button and honors veto and listener replacement', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-radio-group name="channel" value="old">
      <lr-radio value="old">Old</lr-radio>
      <lr-radio-group><lr-radio value="next">Nested</lr-radio></lr-radio-group>
      <span hidden><lr-radio value="next">Hidden</lr-radio></span>
      <lr-radio disabled value="next">Disabled</lr-radio>
      <lr-radio-button value="next">Next</lr-radio-button>
    </lr-radio-group></form>`);
    const group = form.querySelector('lr-radio-group')!;
    group.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
    await chooseRadio(group, 'next');
    expect(group.value).to.equal('old');
    let changes = 0;
    group.addEventListener('lr-change', () => { changes++; });
    await chooseRadio(group, 'next');
    expect(group.querySelector('lr-radio-button')!.checked).to.be.true;
    expect(new FormData(form).get('channel')).to.equal('next');
    await chooseRadio(group, 'next');
    group.addEventListener('lr-change-request', () => { group.value = 'next'; }, { once: true });
    await chooseRadio(group, 'old');
    expect(group.value).to.equal('next');
    expect(changes).to.equal(1);
    let refused = false;
    try { await chooseRadio(group, 'unknown'); } catch { refused = true; }
    expect(refused).to.be.true;
  });

  it('sets only differing checkbox states through the vetoable toggle and form path', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox name="agreed" value="yes" indeterminate>Agree</lr-checkbox></form>`);
    const box = form.querySelector('lr-checkbox')!;
    let changes = 0;
    box.addEventListener('lr-change', () => { changes++; });
    await setChecked(box, false);
    expect(box.indeterminate).to.be.true;
    box.addEventListener('lr-checkbox-toggle-request', event => event.preventDefault(), { once: true });
    await setChecked(box, true);
    expect(box.checked).to.be.false;
    await setChecked(box, true);
    await setChecked(box, true);
    expect(box.indeterminate).to.be.false;
    expect(new FormData(form).get('agreed')).to.equal('yes');
    expect(changes).to.equal(1);
    box.addEventListener('lr-checkbox-toggle-request', () => { box.checked = true; }, { once: true });
    await setChecked(box, false);
    expect(box.checked).to.be.true;
    box.disabled = true;
    let refused = false;
    try { await setChecked(box, false); } catch { refused = true; }
    expect(refused).to.be.true;
    form.reset();
    expect(box.checked).to.be.false;
  });
});
