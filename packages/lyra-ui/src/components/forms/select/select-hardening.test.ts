import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';

async function settle(control: LyraSelect): Promise<void> {
  await aTimeout(0);
  await control.updateComplete;
  await aTimeout(0);
  await control.updateComplete;
}

const part = (el: LyraSelect, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const parts = (el: LyraSelect, name: string): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
const key = (el: LyraSelect, name: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true });
  part(el, 'trigger').dispatchEvent(event);
  return event;
};

async function multiSelect(): Promise<LyraSelect> {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit" multiple with-clear max-options-visible="0">
    <lr-option value="a" .data=${{ id: 'a' }}>Apple</lr-option>
    <lr-option value="b" .data=${{ id: 'b' }}>Banana</lr-option>
    <lr-option value="c" .data=${{ id: 'c' }}>Cherry</lr-option>
  </lr-select>`);
  await settle(el);
  return el;
}

describe('lr-select: a committed empty value no option claims', () => {
  it('removes the chip the user pressed, not a hidden entry', async () => {
    const el = await multiSelect();
    el.value = ['', 'a', 'b'];
    await settle(el);
    expect(el.value).to.deep.equal(['a', 'b']);
    parts(el, 'tag__remove-button')[0]!.click();
    await settle(el);
    expect(el.value).to.deep.equal(['b']);
  });

  it('keeps selectedData, the joined label and the getTag index aligned with value', async () => {
    const el = await multiSelect();
    el.value = ['a', '', 'b'];
    await settle(el);
    expect(el.selectedData.map(entry => (entry as { id: string }).id)).to.deep.equal(['a', 'b']);
    const joined = part(el, 'display-input').textContent!.trim();
    expect(joined).to.equal(new Intl.ListFormat('en', { type: 'unit' }).format(['Apple', 'Banana']));
    const seen: number[] = [];
    el.getTag = (_option, index) => { seen.push(index); return 'x'; };
    await settle(el);
    expect(seen).to.deep.equal([0, 1]);
  });

  it('removes the last visible selection on Backspace', async () => {
    const el = await multiSelect();
    el.value = ['a', ''];
    await settle(el);
    key(el, 'Backspace');
    await settle(el);
    expect(el.value).to.deep.equal([]);
  });

  it('keeps the first visible selection when leaving multiple mode', async () => {
    const el = await multiSelect();
    el.value = ['', 'b'];
    await settle(el);
    el.multiple = false;
    await settle(el);
    expect(el.value).to.equal('b');
  });

  it('proposes and reports only visible values and their data', async () => {
    const el = await multiSelect();
    el.value = ['', 'a'];
    await settle(el);
    const details: Array<{ value: unknown; data: unknown }> = [];
    el.addEventListener('lr-change-request', (event) => details.push({ ...(event as CustomEvent).detail }));
    el.addEventListener('lr-change', (event) => details.push({ ...(event as CustomEvent).detail }));
    await el.show();
    const banana = el.querySelectorAll<LyraOption>('lr-option')[1]!;
    el.shadowRoot!.querySelector<HTMLElement>(`[part="option"][data-value="b"]`)!.click();
    await settle(el);
    expect(banana.selected).to.equal(true);
    expect(details.map(detail => detail.value)).to.deep.equal([['a', 'b'], ['a', 'b']]);
    expect(details.map(detail => (detail.data as unknown[]).length)).to.deep.equal([2, 2]);
  });

  it('does not announce a clear when only a hidden entry remains', async () => {
    const el = await multiSelect();
    el.value = ['', 'a'];
    await settle(el);
    let clears = 0;
    el.addEventListener('lr-clear', () => clears++);
    parts(el, 'tag__remove-button')[0]!.click();
    await settle(el);
    expect(el.value).to.deep.equal([]);
    expect(part(el, 'clear-button') === null).to.equal(true);
    expect(clears).to.equal(0);
  });
});

describe('lr-select: accent appearance', () => {
  it('paints chips, chip remove buttons, the clear button and the unknown badge in the on-brand colour', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select appearance="accent" multiple with-clear label="Fruit"
      style="--lr-form-control-transition: none; --lr-transition-interactive: none">
      <lr-option value="a">Apple</lr-option>
    </lr-select>`);
    el.value = ['a', 'zzz'];
    await settle(el);
    const onBrand = getComputedStyle(part(el, 'trigger')).color;
    expect(getComputedStyle(part(el, 'tag')).color).to.equal(onBrand);
    expect(getComputedStyle(part(el, 'tag__remove-button')).color).to.equal(onBrand);
    expect(getComputedStyle(part(el, 'clear-button')).color).to.equal(onBrand);
    const single = await fixture<LyraSelect>(html`<lr-select appearance="accent" label="Fruit">
      <lr-option value="a">Apple</lr-option>
    </lr-select>`);
    single.value = 'zzz';
    await settle(single);
    expect(getComputedStyle(part(single, 'unknown-value')).color).to.equal(getComputedStyle(part(single, 'trigger')).color);
  });
});

describe('lr-select: multiple-mode adornments', () => {
  for (const dir of ['ltr', 'rtl']) {
    it(`keeps chips clear of start and end adornments and pins end to the inline end (${dir})`, async () => {
      const el = await fixture<LyraSelect>(html`<div dir=${dir} style="inline-size: 30rem"><lr-select multiple label="Fruit">
        <span slot="start" style="display:inline-block;inline-size:40px;block-size:10px"></span>
        <span slot="end" style="display:inline-block;inline-size:40px;block-size:10px"></span>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select></div>`).then(wrap => wrap.querySelector<LyraSelect>('lr-select')!);
      el.value = ['a', 'b'];
      await settle(el);
      await new Promise(requestAnimationFrame);
      await settle(el);
      const start = part(el, 'start').getBoundingClientRect();
      const end = part(el, 'end').getBoundingClientRect();
      const icon = part(el, 'expand-icon').getBoundingClientRect();
      const tags = parts(el, 'tag').map(tag => tag.getBoundingClientRect());
      const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5;
      for (const tag of tags) {
        expect(overlaps(tag, start), 'start').to.equal(false);
        expect(overlaps(tag, end), 'end').to.equal(false);
      }
      // `end` sits next to the expand icon, not in the middle of the trigger.
      const gap = dir === 'ltr' ? icon.left - end.right : end.left - icon.right;
      expect(gap).to.be.lessThan(16);
    });
  }
});

describe('lr-select: validation', () => {
  it('does not mark a disabled control interacted from reportValidity()', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit" required disabled>
      <lr-option value="a">Apple</lr-option>
    </lr-select>`);
    await settle(el);
    expect(el.reportValidity()).to.equal(true);
    el.disabled = false;
    await settle(el);
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });
});

describe('lr-select: keyboard', () => {
  async function fruits(): Promise<LyraSelect> {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">
      <lr-option value="banana">Banana</lr-option>
      <lr-option value="bandana">Bandana</lr-option>
      <lr-option value="cherry">Cherry</lr-option>
    </lr-select>`);
    await settle(el);
    return el;
  }

  it('narrows a closed multi-character type-ahead from the current match', async () => {
    const el = await fruits();
    key(el, 'b');
    await settle(el);
    expect(el.value).to.equal('banana');
    let changes = 0;
    el.addEventListener('change', () => changes++);
    key(el, 'a');
    await settle(el);
    expect(el.value).to.equal('banana');
    expect(changes).to.equal(0);
    key(el, 'n');
    key(el, 'd');
    await settle(el);
    expect(el.value).to.equal('bandana');
  });

  it('narrows an open multi-character type-ahead from the active row', async () => {
    const el = await fruits();
    await el.show();
    await settle(el);
    key(el, 'b');
    await settle(el);
    const active = () => el.shadowRoot!.querySelector('[part="option"][data-active]')?.getAttribute('data-value');
    expect(active()).to.equal('banana');
    key(el, 'a');
    await settle(el);
    expect(active()).to.equal('banana');
  });

  it('ignores navigation keys while a disabled fieldset already disables the host', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-select label="Fruit">
      <lr-option value="banana">Banana</lr-option>
    </lr-select></fieldset>`);
    const el = fieldset.querySelector<LyraSelect>('lr-select')!;
    await settle(el);
    fieldset.disabled = true;
    expect(key(el, 'ArrowDown').defaultPrevented).to.equal(false);
    await settle(el);
    expect(el.open).to.equal(false);
  });

  it('reads option availability live within the same task', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
    </lr-select>`);
    await settle(el);
    await el.show();
    await settle(el);
    key(el, 'Home');
    await settle(el);
    el.querySelectorAll<LyraOption>('lr-option')[1]!.disabled = true;
    key(el, 'ArrowDown');
    key(el, 'Enter');
    await settle(el);
    expect(el.value).to.equal('c');
  });
});

describe('lr-select: closed-set properties', () => {
  it('restores defaults on removal and normalizes unsupported writes', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit" label-display="hidden" label-placement="start" sync="width">
      <lr-option value="a">Apple</lr-option>
    </lr-select>`);
    await settle(el);
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('sync');
    await settle(el);
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.sync).to.equal(undefined);
    const loose = el as unknown as Record<string, unknown>;
    loose['size'] = 'huge';
    loose['appearance'] = 'loud';
    loose['placement'] = 'sideways';
    loose['labelDisplay'] = 'gone';
    await settle(el);
    expect([el.size, el.appearance, el.placement, el.labelDisplay]).to.deep.equal(['m', 'outlined', 'bottom', 'visible']);
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.getAttribute('appearance')).to.equal('outlined');
    el.setAttribute('size', 'large');
    await settle(el);
    expect(el.size).to.equal('large');
  });
});

describe('lr-select: consumer hooks', () => {
  it('falls back to built-in rendering when getTag or getUnknownLabel misbehave', async () => {
    const el = await multiSelect();
    el.value = ['a', 'zzz'];
    (el as unknown as { getTag: unknown }).getTag = 'not a function';
    (el as unknown as { getUnknownLabel: unknown }).getUnknownLabel = () => 42;
    await settle(el);
    expect(parts(el, 'tag__content').map(node => node.textContent!.trim())).to.deep.equal(['Apple', 'zzz']);
    el.getTag = () => { throw new Error('boom'); };
    el.getUnknownLabel = () => { throw new Error('boom'); };
    el.requestUpdate();
    await settle(el);
    expect(parts(el, 'tag__content').map(node => node.textContent!.trim())).to.deep.equal(['Apple', 'zzz']);
  });
});

describe('lr-select: reduced motion and forced colours', () => {
  it('honours a reduce-motion scope over the popup and field transition hooks', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div style="--_lr-motion-duration: 0.001ms; --_lr-motion-transition: 0.001ms linear">
      <lr-select label="Fruit" style="--show-duration: 5s; --hide-duration: 5s; --lr-form-control-transition: background-color 5s">
        <lr-option value="a">Apple</lr-option>
      </lr-select></div>`);
    const el = wrap.querySelector<LyraSelect>('lr-select')!;
    await settle(el);
    const seconds = (value: string) => Math.max(...value.split(',').map(entry => parseFloat(entry)));
    expect(seconds(getComputedStyle(part(el, 'listbox')).transitionDuration)).to.be.lessThan(0.01);
    expect(seconds(getComputedStyle(part(el, 'trigger')).transitionDuration)).to.be.lessThan(0.01);
    await el.show();
    await settle(el);
    expect(seconds(getComputedStyle(part(el, 'listbox')).transitionDuration)).to.be.lessThan(0.01);
  });

  it('keeps borders on filled triggers, chips and badges under forced colours', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-select appearance="filled" label="Filled"><lr-option value="a">Apple</lr-option></lr-select>
      <lr-select appearance="accent" multiple label="Accent"><lr-option value="a">Apple</lr-option></lr-select>
    </div>`);
    const [filled, accent] = [...wrap.querySelectorAll<LyraSelect>('lr-select')];
    accent!.value = ['a'];
    await Promise.all([settle(filled!), settle(accent!)]);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      for (const el of [filled!, accent!]) {
        const trigger = getComputedStyle(part(el, 'trigger'));
        expect(trigger.borderTopColor).to.not.equal('rgba(0, 0, 0, 0)');
        expect(trigger.borderTopColor).to.not.equal(trigger.backgroundColor);
      }
      expect(getComputedStyle(part(accent!, 'tag')).borderTopStyle).to.not.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-select: closed-set attributes', () => {
  const sets = [
    ['size', 'size', 'm'],
    ['appearance', 'appearance', 'outlined'],
    ['placement', 'placement', 'bottom'],
    ['label-display', 'labelDisplay', 'visible'],
    ['label-placement', 'labelPlacement', 'top'],
    ['sync', 'sync', undefined],
  ] as const;
  for (const [attribute, property, fallback] of sets) {
    it(`replaces an unsupported ${attribute} in markup, setAttribute() and property writes`, async () => {
      const host = await fixture<HTMLDivElement>(`<div><lr-select label="Fruit" ${attribute}="bogus"></lr-select></div>`);
      const el = host.querySelector<LyraSelect>('lr-select')!;
      const loose = el as unknown as Record<string, unknown>;
      await settle(el);
      const reflected = fallback ?? null;
      expect([loose[property], el.getAttribute(attribute)], 'markup').to.deep.equal([fallback, reflected]);
      el.setAttribute(attribute, 'still-bogus');
      await settle(el);
      expect([loose[property], el.getAttribute(attribute)], 'setAttribute').to.deep.equal([fallback, reflected]);
      loose[property] = 'bogus';
      expect(loose[property], 'synchronous property readback').to.equal(fallback);
    });
  }

  it('keeps reflecting the declared defaults on a bare select', async () => {
    const el = await fixture<LyraSelect>(html`<lr-select label="Fruit"></lr-select>`);
    await settle(el);
    expect(sets.map(([attribute]) => el.getAttribute(attribute))).to.deep.equal(['m', 'outlined', 'bottom', 'visible', 'top', null]);
  });
});

describe('lr-select: previousValue', () => {
  it('reports only the visible previous selection', async () => {
    const el = await multiSelect();
    el.value = ['', 'a'];
    await settle(el);
    const previous: unknown[] = [];
    for (const name of ['lr-change-request', 'lr-input', 'lr-change']) {
      el.addEventListener(name, (event) => previous.push((event as CustomEvent<{ previousValue: unknown }>).detail.previousValue));
    }
    await el.show();
    el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-value="b"]')!.click();
    await settle(el);
    expect(previous).to.deep.equal([['a'], ['a'], ['a']]);
  });
});

describe('lr-select: adornment insets', () => {
  async function adorned(style: string): Promise<{ wrap: HTMLElement; el: LyraSelect }> {
    const wrap = await fixture<HTMLElement>(`<div style="${style}"><lr-select multiple label="Fruit">
      <span slot="start" style="display:inline-block;inline-size:40px;block-size:10px"></span>
      <span slot="end" style="display:inline-block;inline-size:40px;block-size:10px"></span>
      <lr-option value="a">A selection label long enough to fill the whole row of chips</lr-option>
    </lr-select></div>`);
    const el = wrap.querySelector<LyraSelect>('lr-select')!;
    // Uncapped, so the chip spans exactly the room the row leaves it.
    el.style.setProperty('--tag-max-size', '100%');
    el.value = ['a'];
    await frames(el);
    return { wrap, el };
  }
  async function frames(el: LyraSelect): Promise<void> {
    await settle(el);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await settle(el);
  }
  const edges = (el: LyraSelect) => {
    const rect = (name: string) => part(el, name).getBoundingClientRect();
    return { start: rect('start'), end: rect('end'), tag: rect('tag') };
  };

  it('keeps a chip that fills the row clear of both adornments', async () => {
    const { el } = await adorned('inline-size: 18rem');
    const { start, end, tag } = edges(el);
    expect(tag.left, 'start').to.be.at.least(start.right);
    expect(end.left - tag.right, 'end separation').to.be.above(1);
    expect(end.left - tag.right, 'the chip fills the row').to.be.below(24);
  });

  it('measures the adornments in layout pixels under a scaled ancestor', async () => {
    const { el } = await adorned('inline-size: 18rem; transform: scale(0.5); transform-origin: 0 0');
    const { start, end, tag } = edges(el);
    expect(tag.left, 'start').to.be.at.least(start.right);
    expect(tag.right, 'end').to.be.at.most(end.left);
  });

  it('forgets the insets of adornments removed outside multiple mode', async () => {
    const { el } = await adorned('inline-size: 18rem');
    el.multiple = false;
    await frames(el);
    for (const node of el.querySelectorAll('span')) node.remove();
    await frames(el);
    el.multiple = true;
    await frames(el);
    const bare = await fixture<LyraSelect>(html`<lr-select multiple label="Fruit" style="inline-size: 18rem; --tag-max-size: 100%">
      <lr-option value="a">A selection label long enough to fill the whole row of chips</lr-option>
    </lr-select>`);
    bare.value = ['a'];
    await frames(bare);
    expect(part(el, 'tag').getBoundingClientRect().width).to.be.closeTo(part(bare, 'tag').getBoundingClientRect().width, 0.5);
  });
});

describe('lr-select: disabled forced colours', () => {
  it('paints the trigger and chip edges of a disabled select in GrayText', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <span style="color: GrayText">gray</span>
      ${(['filled', 'accent', 'plain'] as const).map(appearance => html`<lr-select disabled multiple label="Fruit"
        appearance=${appearance} style="--lr-form-control-transition: none"><lr-option value="a">Apple</lr-option></lr-select>`)}
    </div>`);
    const selects = [...wrap.querySelectorAll<LyraSelect>('lr-select')];
    for (const el of selects) el.value = ['a', 'gone'];
    await Promise.all(selects.map(settle));
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const gray = getComputedStyle(wrap.querySelector('span')!).color;
      for (const el of selects) {
        const borders = [part(el, 'trigger'), ...parts(el, 'tag')].map(node => getComputedStyle(node).borderTopColor);
        expect(borders, el.appearance).to.deep.equal([gray, gray, gray]);
      }
    } finally {
      await setForcedColors('none');
    }
  });
});
