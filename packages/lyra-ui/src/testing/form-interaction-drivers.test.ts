import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-number-input.js';
import '../components/lr-native-time-input.js';
import '../components/lr-textarea.js';
import '../components/lr-checkbox.js';
import '../components/lr-radio.js';
import '../components/lr-radio-button.js';
import '../components/lr-radio-group.js';
import '../components/lr-date-time-input.js';
import '../components/lr-command-palette.js';
import '../components/lr-thread-list.js';
import { chooseRadio, setChecked, typeIntoControl, typeIntoSearch } from './index.js';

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

  it('refuses a disabled or detached radio group without changing its value', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-radio-group name="size" value="s">
      <lr-radio value="s">S</lr-radio><lr-radio value="m">M</lr-radio>
    </lr-radio-group></fieldset></form>`);
    const group = form.querySelector('lr-radio-group')!;
    const attempt = async (): Promise<string> => chooseRadio(group, 'm').then(() => 'chosen', (error: Error) => error.message);
    form.querySelector('fieldset')!.disabled = true;
    expect(await attempt()).to.equal('chooseRadio(): the group must be mounted and enabled.');
    form.querySelector('fieldset')!.disabled = false;
    group.remove();
    expect(await attempt()).to.equal('chooseRadio(): the group must be mounted and enabled.');
    expect(group.value).to.equal('s');
    form.querySelector('fieldset')!.append(group);
    expect(await attempt()).to.equal('chosen');
    expect(new FormData(form).get('size')).to.equal('m');
  });

  it('sets only differing checkbox states through the vetoable toggle and form path', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox name="agreed" value="yes" indeterminate>Agree</lr-checkbox></form>`);
    const box = form.querySelector('lr-checkbox')!;
    let changes = 0;
    box.addEventListener('lr-change', () => { changes++; });
    await setChecked(box, false);
    expect(box.indeterminate).to.be.true;
    box.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
    await setChecked(box, true);
    expect(box.checked).to.be.false;
    await setChecked(box, true);
    await setChecked(box, true);
    expect(box.indeterminate).to.be.false;
    expect(new FormData(form).get('agreed')).to.equal('yes');
    expect(changes).to.equal(1);
    box.addEventListener('lr-change-request', () => { box.checked = true; }, { once: true });
    await setChecked(box, false);
    expect(box.checked).to.be.true;
    box.disabled = true;
    let refused = false;
    try { await setChecked(box, false); } catch { refused = true; }
    expect(refused).to.be.true;
    form.reset();
    expect(box.checked).to.be.false;
  });

  it('types a whole value into lr-number-input and refuses readonly and disabled', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-number-input']>(html`<lr-number-input></lr-number-input>`);
    await typeIntoControl(el, '7');
    expect(el.value).to.equal('7');
    for (const flag of ['readonly', 'disabled'] as const) {
      el[flag] = true;
      let refused = false;
      try { await typeIntoControl(el, '8'); } catch { refused = true; }
      expect(refused, flag).to.be.true;
    }
  });

  it('types a date-time through its date and time editors, then clears it', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="when"></lr-date-time-input></form>`);
    const el = form.querySelector('lr-date-time-input')!;
    const events: string[] = [];
    for (const name of ['lr-input', 'lr-change']) el.addEventListener(name, () => { events.push(name); });
    await typeIntoControl(el, '2026-03-04T13:45');
    expect(el.value).to.equal('2026-03-04T13:45');
    expect(new FormData(form).get('when')).to.equal('2026-03-04T13:45');
    expect(el.validity.valid).to.be.true;
    expect(events).to.include('lr-input');
    expect(events).to.include('lr-change');
    await typeIntoControl(el, '2026-03-04T13:45');
    await typeIntoControl(el, '');
    expect(el.value).to.equal('');
    let malformed = false;
    try { await typeIntoControl(el, 'tomorrow'); } catch { malformed = true; }
    expect(malformed).to.be.true;
  });

  it('keeps a time a listener replaced without committing over it', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`<lr-date-time-input></lr-date-time-input>`);
    const time = el.shadowRoot!.querySelector('lr-time-input')!;
    let commits = 0;
    time.addEventListener('lr-change', () => { commits++; });
    time.addEventListener('lr-input', () => { time.value = '09:00'; }, { once: true });
    await typeIntoControl(el, '2026-03-04T13:45');
    expect(time.value).to.equal('09:00');
    expect(commits).to.equal(0);
    await typeIntoControl(el, '2026-03-04T13:45:30.5');
    expect(time.value).to.equal('13:45:30.500');
    expect(commits).to.equal(1);
  });

  it('leaves a search field alone once a beforeinput listener edits or removes it', async () => {
    const list = await fixture<HTMLElementTagNameMap['lr-thread-list']>(html`<lr-thread-list searchable .threads=${[{ id: 't1', title: 'Budget', timestamp: new Date() }]}></lr-thread-list>`);
    const field = list.shadowRoot!.querySelector<HTMLInputElement>('input[type="search"]')!;
    let inputs = 0;
    field.addEventListener('input', () => { inputs++; });
    list.addEventListener('beforeinput', () => { field.value = 'mine'; }, { once: true });
    await typeIntoSearch(list, 'budget');
    expect(field.value).to.equal('mine');
    list.addEventListener('beforeinput', () => { list.remove(); }, { once: true });
    await typeIntoSearch(list, 'budget');
    expect(inputs).to.equal(0);
  });

  it('leaves a search field alone once it moved to another host', async () => {
    const mount = () => {
      const host = document.createElement('div');
      const renderRoot = host.attachShadow({ mode: 'open' });
      return Object.assign(host, { renderRoot, updateComplete: Promise.resolve(true) });
    };
    const search = () => Object.assign(document.createElement('input'), { type: 'search' });
    const [host, other, field] = [mount(), mount(), search()];
    (await fixture<HTMLElement>(html`<div></div>`)).append(host, other);
    host.renderRoot.append(field);
    let inputs = 0;
    field.addEventListener('input', () => { inputs++; });
    host.addEventListener('beforeinput', () => { field.replaceWith(search()); other.renderRoot.append(field); }, { once: true });
    await typeIntoSearch(host, 'budget');
    expect([field.value, inputs]).to.deep.equal(['', 0]);
    await typeIntoSearch(host, 'budget');
    expect(host.renderRoot.querySelector('input')!.value).to.equal('budget');
  });

  it('refuses a readonly or disabled date-time input', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`<lr-date-time-input></lr-date-time-input>`);
    for (const flag of ['readonly', 'disabled'] as const) {
      el[flag] = true;
      let refused = false;
      try { await typeIntoControl(el, '2026-03-04T13:45'); } catch { refused = true; }
      expect(refused, flag).to.be.true;
      el[flag] = false;
    }
  });

  it('types into the search field of a command palette and a thread list', async () => {
    const palette = await fixture<HTMLElementTagNameMap['lr-command-palette']>(html`<lr-command-palette open
      .commands=${[{ commandId: 'a', label: 'Alpha' }, { commandId: 'b', label: 'Beta' }]}></lr-command-palette>`);
    const queries: string[] = [];
    palette.addEventListener('lr-query-change', event => { queries.push((event as CustomEvent<{ query: string }>).detail.query); });
    await typeIntoSearch(palette, 'bet');
    expect(palette.query).to.equal('bet');
    expect(queries).to.deep.equal(['bet']);
    await typeIntoSearch(palette, 'bet');
    expect(queries.length).to.equal(1);
    palette.addEventListener('beforeinput', event => event.preventDefault(), { once: true });
    await typeIntoSearch(palette, 'zzz');
    expect(palette.query).to.equal('bet');
    palette.open = false;
    await palette.updateComplete;
    let refused = false;
    try { await typeIntoSearch(palette, 'x'); } catch { refused = true; }
    expect(refused).to.be.true;

    const list = await fixture<HTMLElementTagNameMap['lr-thread-list']>(html`<lr-thread-list searchable .threads=${[{ id: 't1', title: 'Budget', timestamp: new Date() }]}></lr-thread-list>`);
    const texts: string[] = [];
    list.addEventListener('lr-filter-change', event => { texts.push((event as CustomEvent<{ text: string }>).detail.text); });
    await typeIntoSearch(list, 'budget');
    expect(texts).to.deep.equal(['budget']);
  });

  it('rejects never-mounted controls without hanging on updateComplete', async () => {
    const attempts: Promise<unknown>[] = [
      typeIntoControl(document.createElement('lr-input'), 'text'),
      typeIntoControl(document.createElement('lr-date-time-input'), '2026-03-04T13:45'),
      typeIntoSearch(document.createElement('lr-command-palette'), 'query'),
      chooseRadio(document.createElement('lr-radio-group'), 'a'),
      setChecked(document.createElement('lr-checkbox'), true),
    ];
    for (const attempt of attempts) {
      let rejected = false;
      await attempt.catch((error: unknown) => {
        rejected = error instanceof Error;
      });
      expect(rejected).to.equal(true);
    }
  });
});
