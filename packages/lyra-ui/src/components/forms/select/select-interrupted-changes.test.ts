import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';

const options = html`<lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option><lr-option value="c">Cherry</lr-option>`;
const rows = (el: LyraSelect): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]')];
const removeButtons = (el: LyraSelect): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]')];
async function multiple(value: string[]): Promise<LyraSelect> {
  const el = await fixture<LyraSelect>(html`<lr-select multiple label="Fruit">${options}</lr-select>`);
  el.value = value;
  await el.updateComplete;
  return el;
}

it('keeps only the first value when leaving multiple before its options are known', () => {
  const el = document.createElement('lr-select') as LyraSelect;
  el.multiple = true;
  el.value = ['', 'b'];
  el.multiple = false;
  expect(el.value).to.equal('');
  el.multiple = true;
  el.value = ['b', 'a'];
  el.multiple = false;
  expect(el.value).to.equal('b');
});

it('resolves show() at once while open or disabled', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  let shows = 0;
  el.addEventListener('lr-show', () => { shows += 1; });
  await el.show();
  await el.show();
  expect([el.open, shows]).to.deep.equal([true, 1]);
  await el.hide();
  el.disabled = true;
  await el.show();
  expect([el.open, shows]).to.deep.equal([false, 1]);
});

it('clears a custom error for a nullish message', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  el.setCustomValidity('Choose another fruit');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(null as unknown as string);
  expect([el.checkValidity(), el.validationMessage]).to.deep.equal([true, '']);
});

it('ignores a second choice made while the first is still being proposed', async () => {
  const el = await multiple(['a', 'ghost']);
  el.withUnknownOption = true;
  await el.show();
  await el.updateComplete;
  const unknown = rows(el).find((row) => row.hasAttribute('data-unknown-value'))!;
  let requests = 0;
  el.addEventListener('lr-change-request', () => {
    requests += 1;
    if (requests === 1) {
      rows(el)[2]!.click();
      unknown.click();
    }
  });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect([...el.value].sort()).to.deep.equal(['a', 'b', 'ghost']);
});

it('drops a choice whose option data was replaced while it was being proposed', async () => {
  const el = await multiple(['a']);
  await el.show();
  await el.updateComplete;
  const option = el.querySelectorAll('lr-option')[1]!;
  el.addEventListener('lr-change-request', () => { option.data = { revised: true }; }, { once: true });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(el.value).to.deep.equal(['a']);
  rows(el)[1]!.click();
  expect(el.value).to.deep.equal(['a', 'b']);
});

it('leaves focus where the user moved it after removing a tag, and keeps a vetoed tag focused', async () => {
  const el = await multiple(['a', 'b', 'c']);
  const outside = document.createElement('button');
  el.after(outside);
  try {
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-change-request', veto);
    const first = removeButtons(el)[0]!;
    first.focus();
    first.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a', 'b', 'c']);
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
    el.removeEventListener('lr-change-request', veto);
    first.click();
    outside.focus();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b', 'c']);
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    outside.remove();
  }
});

it('does not invert open state when a veto listener also rewrites open', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  el.addEventListener('lr-show', (event) => {
    el.open = false;
    event.preventDefault();
  }, { once: true });
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);

  await el.show();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  el.addEventListener('lr-hide', (event) => {
    el.open = true;
    event.preventDefault();
  }, { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(el.hasAttribute('open')).to.equal(true);
});

it('honors disablement and removal inside lr-show/lr-hide and does not emit lr-hide on detached open writes', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  el.addEventListener('lr-show', () => { el.disabled = true; }, { once: true });
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);

  el.disabled = false;
  await el.updateComplete;
  await el.show();
  await el.updateComplete;
  el.addEventListener('lr-hide', (event) => {
    el.disabled = true;
    event.preventDefault();
  }, { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open).to.equal(false);

  el.disabled = false;
  await el.updateComplete;
  await el.show();
  await el.updateComplete;
  el.addEventListener('lr-hide', (event) => {
    el.remove();
    event.preventDefault();
  }, { once: true });
  el.open = false;
  await el.updateComplete;
  expect(el.open).to.equal(false);

  const detachedEvents: string[] = [];
  for (const name of ['lr-show', 'lr-hide', 'lr-after-show', 'lr-after-hide'] as const) {
    el.addEventListener(name, () => detachedEvents.push(name));
  }
  el.open = true;
  await el.updateComplete;
  expect(detachedEvents).to.deep.equal([]);
});

it('preserves unrelated focus and unfocused body on programmatic, disable, and listener-redirected closes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-select label="Fruit">${options}</lr-select>
      <input id="unrelated-select-input" type="text" />
    </div>
  `);
  const el = wrapper.querySelector<LyraSelect>('lr-select')!;
  const outside = wrapper.querySelector<HTMLInputElement>('#unrelated-select-input')!;

  await el.show();
  await el.updateComplete;
  outside.focus();
  expect(document.activeElement === outside).to.equal(true);
  await el.hide();
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);

  await el.show();
  await el.updateComplete;
  outside.focus();
  el.open = false;
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);

  await el.show();
  await el.updateComplete;
  outside.focus();
  el.disabled = true;
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  (document.activeElement as HTMLElement | null)?.blur?.();
  await el.show();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.open = false;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  await el.show();
  await el.updateComplete;
  el.focus();
  el.addEventListener('lr-change', () => outside.focus(), { once: true });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
});

it('announces nothing when show() and hide() cancel out in one task', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  const events: string[] = [];
  for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) {
    el.addEventListener(name, () => events.push(name));
  }
  await Promise.all([el.show(), el.hide()]);
  await el.updateComplete;
  await nextFrame();
  expect(events).to.deep.equal([]);
  expect(el.open).to.equal(false);

  await el.show();
  expect(events.splice(0)).to.deep.equal(['lr-show', 'lr-after-show']);
  await Promise.all([el.hide(), el.show()]);
  await el.updateComplete;
  await nextFrame();
  expect(events).to.deep.equal([]);
  expect(el.open).to.equal(true);
  await el.hide();
  expect(events.splice(0)).to.deep.equal(['lr-hide', 'lr-after-hide']);

  // The pair interrupts an opening that is still settling: it finishes once.
  const opening = el.show();
  await el.updateComplete;
  await Promise.all([el.hide(), el.show()]);
  await opening;
  expect(events).to.deep.equal(['lr-show', 'lr-after-show']);
});

for (const [running, request, after] of [['hide', 'lr-show', 'lr-after-hide'], ['show', 'lr-hide', 'lr-after-show']] as const) {
  it(`finishes a running ${running}() when an ${request} listener reverses the opposite request`, async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit" style="--show-duration: 300ms; --hide-duration: 300ms">${options}</lr-select>`);
    const opposite = running === 'hide' ? 'show' : 'hide';
    if (running === 'hide') await el.show();
    const events: string[] = [];
    for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const) el.addEventListener(name, () => events.push(name));
    const finished = el[running]();
    await el.updateComplete;
    let reversed = false;
    el.addEventListener(request, () => { void el[running]().then(() => { reversed = true; }); }, { once: true });
    await el[opposite]();
    await waitUntil(() => events.includes(after), `${after} never fired`);
    await finished;
    await waitUntil(() => reversed, 'the reversing call stayed pending');
    expect(events).to.deep.equal([`lr-${running}`, request, after]);
    expect(el.open).to.equal(running === 'show');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="listbox"]')!).display !== 'none').to.equal(running === 'show');
  });
}

it('settles hide() after disabling the control interrupted an opening', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit" style="--show-duration: 300ms; --hide-duration: 300ms">${options}</lr-select>`);
  void el.show();
  await el.updateComplete;
  el.disabled = true;
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  let hidden = false;
  void el.show();
  void el.hide().then(() => { hidden = true; });
  await waitUntil(() => hidden, 'hide() stayed pending');
});

for (const name of ['lr-select', 'lr-combobox'] as const) {
  it(`${name} settles a show() that reverses hide() right after the first silent opening`, async () => {
    const el = document.createElement(name);
    el.innerHTML = '<lr-option value="a">Apple</lr-option>';
    document.body.append(el);
    try {
      const act = async (): Promise<string> => {
        await el.show();
        void el.hide();
        await el.show();
        return 'settled';
      };
      // wait-reason: only a transition that never settles reaches this limit.
      expect(await Promise.race([act(), new Promise((resolve) => setTimeout(resolve, 3000, 'pending'))])).to.equal('settled');
      expect(el.open).to.equal(true);
    } finally {
      el.remove();
    }
  });
}

describe('select opened before its first render', () => {
  const create = (): LyraSelect => {
    const el = document.createElement('lr-select');
    el.innerHTML = '<lr-option value="a">Apple</lr-option>';
    return el;
  };
  const cases: [string, boolean, (el: LyraSelect) => Promise<unknown>][] = [
    ['show()', true, (el) => el.show()],
    ['show() and hide()', false, (el) => Promise.all([el.show(), el.hide()])],
    ['hide() of an initially open list', false, (el) => { el.open = true; return el.hide(); }],
  ];
  for (const [name, open, act] of cases) {
    it(`settles ${name} without lifecycle events`, async () => {
      const el = create();
      const seen: string[] = [];
      for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) el.addEventListener(type, () => seen.push(type));
      document.body.append(el);
      try {
        // wait-reason: only a transition that never settles reaches this limit.
        const settled = await Promise.race([act(el).then(() => 'settled'), new Promise(resolve => setTimeout(resolve, 3000, 'pending'))]);
        expect(settled).to.equal('settled');
        expect(el.open).to.equal(open);
        expect(seen).to.deep.equal([]);
        if (open) {
          await el.hide();
          expect(seen).to.deep.equal(['lr-hide', 'lr-after-hide']);
        }
      } finally {
        el.remove();
      }
    });
  }
});
