import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-radio.js';
import '../../lr-radio-button.js';
import '../../lr-radio-group.js';
import type { LyraRadio } from '../../lr-radio.js';
import type { LyraRadioGroup } from '../../lr-radio-group.js';

const settle = async (el: LyraRadio | LyraRadioGroup): Promise<void> => {
  await el.updateComplete;
  await aTimeout(0);
  await el.updateComplete;
};
const part = (el: Element, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const radiosOf = (group: LyraRadioGroup): LyraRadio[] => [...group.querySelectorAll<LyraRadio>('lr-radio, lr-radio-button')];

describe('lr-radio value reflection', () => {
  for (const tag of ['lr-radio', 'lr-radio-button']) {
    it(`${tag}: null and a removed attribute restore 'on' without reflecting it`, async () => {
      const wrap = await fixture<HTMLDivElement>(`<div><${tag} value="x">X</${tag}><${tag} value="on">On</${tag}><${tag}>Bare</${tag}></div>`);
      const [custom, explicitOn, bare] = [...wrap.children] as LyraRadio[];
      await Promise.all([settle(custom!), settle(explicitOn!), settle(bare!)]);
      custom!.value = null;
      await settle(custom!);
      expect(custom!.value).to.equal('on');
      expect(custom!.hasAttribute('value'), 'null after a custom value').to.equal(false);
      explicitOn!.value = null;
      await settle(explicitOn!);
      expect(explicitOn!.hasAttribute('value'), 'null after an explicit on').to.equal(false);
      bare!.value = 'on';
      await settle(bare!);
      expect(bare!.getAttribute('value'), 'explicit on').to.equal('on');
      custom!.setAttribute('value', 'y');
      custom!.removeAttribute('value');
      await settle(custom!);
      expect(custom!.value).to.equal('on');
      expect(custom!.hasAttribute('value'), 'removed attribute').to.equal(false);
    });
  }
});

describe('lr-radio-group focus rescue', () => {
  for (const loss of ['remove', 'disable', 'hide', 'inert'] as const) {
    it(`moves focus to the new tab stop when the focused radio is ${loss}d`, async () => {
      const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" value="a">
        <lr-radio value="a">A</lr-radio>
        <lr-radio value="b">B</lr-radio>
        <lr-radio value="c">C</lr-radio>
      </lr-radio-group>`);
      const [a, b] = radiosOf(group);
      await settle(group);
      await focusByKeyboard(a!);
      expect(a!.matches(':focus-within')).to.equal(true);
      if (loss === 'remove') a!.remove();
      else if (loss === 'disable') a!.disabled = true;
      else if (loss === 'hide') a!.hidden = true;
      else a!.inert = true;
      await waitUntil(() => b!.matches(':focus-within'), `focus was not rescued after ${loss}`, { timeout: 1000 });
    });
  }

  it('leaves focus alone when it already moved outside the group', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div><button>outside</button><lr-radio-group label="Plan" value="a">
      <lr-radio value="a">A</lr-radio>
      <lr-radio value="b">B</lr-radio>
    </lr-radio-group></div>`);
    const group = wrap.querySelector<LyraRadioGroup>('lr-radio-group')!;
    const [a] = radiosOf(group);
    await settle(group);
    await focusByKeyboard(a!);
    const outside = wrap.querySelector('button')!;
    outside.focus();
    a!.disabled = true;
    await settle(group);
    await aTimeout(20);
    expect(document.activeElement === outside).to.equal(true);
  });
});

describe('lr-radio-group empty-string values', () => {
  it('clears on null instead of selecting a value="" radio', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan">
      <lr-radio value="">None</lr-radio>
      <lr-radio value="x">X</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    group.value = 'x';
    (group as unknown as { value: string | null }).value = null;
    await settle(group);
    expect(radiosOf(group).map(radio => radio.checked)).to.deep.equal([false, false]);
    group.value = '';
    await settle(group);
    expect(radiosOf(group).map(radio => radio.checked)).to.deep.equal([true, false]);
  });

  it('keeps an empty-string selection pending until its radio arrives', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan">
      <lr-radio value="x">X</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    group.value = '';
    const none = document.createElement('lr-radio') as LyraRadio;
    none.value = '';
    group.append(none);
    await settle(group);
    await aTimeout(0);
    expect(none.checked).to.equal(true);
  });

  it('restores an empty-string default on form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-radio-group name="plan" value="">
      <lr-radio value="">None</lr-radio>
      <lr-radio value="a">A</lr-radio>
    </lr-radio-group></form>`);
    const group = form.querySelector<LyraRadioGroup>('lr-radio-group')!;
    await settle(group);
    const [none, a] = radiosOf(group);
    expect(none!.checked).to.equal(true);
    a!.click();
    await settle(group);
    expect(a!.checked).to.equal(true);
    form.reset();
    await settle(group);
    expect([none!.checked, a!.checked]).to.deep.equal([true, false]);
    expect(group.hasAttribute('value')).to.equal(true);
  });
});

describe('lr-radio-group validity', () => {
  it('checkValidity() reflects a same-task membership change', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" required value="a">
      <lr-radio value="a">A</lr-radio>
      <lr-radio value="b">B</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    expect(group.checkValidity()).to.equal(true);
    radiosOf(group)[0]!.remove();
    expect(group.checkValidity()).to.equal(false);
    expect(group.matches(':state(user-invalid)')).to.equal(false);
  });

  it('reportValidity() on a disabled group does not mark it interacted', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" required disabled>
      <lr-radio value="a">A</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    expect(group.reportValidity()).to.equal(true);
    group.disabled = false;
    await settle(group);
    expect(group.matches(':state(invalid)')).to.equal(true);
    expect(group.matches(':state(user-invalid)')).to.equal(false);
  });
});

describe('lr-radio-group change requests and the Shoelace default', () => {
  it('refuses a proposal whose radio value changed while the request dispatched', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" value="a">
      <lr-radio value="a">A</lr-radio>
      <lr-radio value="b">B</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    const [, b] = radiosOf(group);
    const changes: unknown[] = [];
    group.addEventListener('lr-change-request', () => { b!.value = 'changed'; }, { once: true });
    group.addEventListener('lr-change', (event) => changes.push((event as CustomEvent).detail.value));
    b!.click();
    await settle(group);
    expect(group.value).to.equal('a');
    expect(b!.checked).to.equal(false);
    expect(changes).to.deep.equal([]);
  });

  it('applies default-value synchronously on upgrade', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.innerHTML = '<form><lr-radio-group name="plan" default-value="b"><lr-radio value="a">A</lr-radio><lr-radio value="b">B</lr-radio></lr-radio-group></form>';
    const form = host.querySelector('form')!;
    const group = form.querySelector<LyraRadioGroup>('lr-radio-group')!;
    expect(group.value).to.equal('b');
    expect(group.defaultValue).to.equal('b');
    expect(new FormData(form).get('plan')).to.equal('b');
    await settle(group);
  });
});

describe('closed-set normalization', () => {
  it('normalizes unsupported group and radio writes', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" label-display="hidden" label-placement="start">
      <lr-radio value="a">A</lr-radio>
    </lr-radio-group>`);
    const [radio] = radiosOf(group);
    await settle(group);
    const loose = group as unknown as Record<string, unknown>;
    loose['orientation'] = 'diagonal';
    loose['size'] = 'huge';
    loose['labelDisplay'] = 'gone';
    await settle(group);
    expect(group.orientation).to.equal('vertical');
    expect(group.getAttribute('orientation')).to.equal('vertical');
    expect(group.size).to.equal('m');
    expect(group.labelDisplay).to.equal('visible');
    expect(radio!.effectiveSize).to.equal('m');
    group.removeAttribute('label-placement');
    await settle(group);
    expect(group.labelPlacement).to.equal('top');
    const looseRadio = radio as unknown as Record<string, unknown>;
    looseRadio['appearance'] = 'weird';
    looseRadio['size'] = 'huge';
    await settle(radio!);
    expect(radio!.appearance).to.equal('default');
    expect(radio!.size).to.equal('m');
    expect(radio!.getAttribute('appearance')).to.equal('default');
  });
});

describe('lr-radio-group membership observation and whitespace', () => {
  type Internals = { syncRadios(): void; scheduleMembershipSync(): void };
  const countSyncs = (group: LyraRadioGroup): { count: number } => {
    const counter = { count: 0 };
    const internals = group as unknown as Internals;
    const original = internals.syncRadios.bind(group);
    internals.syncRadios = () => { counter.count++; original(); };
    return counter;
  };

  it('coalesces scheduled membership syncs', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan"><lr-radio value="a">A</lr-radio></lr-radio-group>`);
    await settle(group);
    const counter = countSyncs(group);
    const internals = group as unknown as Internals;
    internals.scheduleMembershipSync();
    internals.scheduleMembershipSync();
    internals.scheduleMembershipSync();
    await aTimeout(0);
    expect(counter.count).to.equal(1);
  });

  it('ignores styling churn inside named slots', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan">
      <div slot="toolbar"><button class="x">Filter</button></div>
      <lr-radio value="a">A</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    const counter = countSyncs(group);
    const button = group.querySelector('button')!;
    for (let i = 0; i < 3; i++) {
      button.classList.toggle('x');
      button.style.color = i % 2 ? 'red' : 'blue';
      await aTimeout(0);
    }
    expect(counter.count).to.equal(0);
  });

  it('renders no template whitespace under a preserving white-space', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" style="white-space: pre"><lr-radio value="a">A</lr-radio></lr-radio-group>`);
    await settle(group);
    expect(renderedTemplateWhitespace(group.shadowRoot!)).to.deep.equal([]);
  });
});

describe('disabled radio styling', () => {
  it('dims a radio synchronously when an ancestor fieldset disables it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-radio value="a" style="--lr-transition-interactive: none">A</lr-radio>
      <lr-radio-button value="b" style="--lr-transition-interactive: none">B</lr-radio-button>
    </fieldset>`);
    const [radio, button] = [...fieldset.children] as LyraRadio[];
    await Promise.all([settle(radio!), settle(button!)]);
    fieldset.disabled = true;
    expect(getComputedStyle(part(radio!, 'base')).cursor).to.equal('not-allowed');
    expect(getComputedStyle(part(button!, 'button')).cursor).to.equal('not-allowed');
  });

  it('paints disabled checked controls in GrayText under forced colours', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-radio checked value="a">A</lr-radio>
      <lr-radio checked disabled value="b">B</lr-radio>
      <lr-radio-button checked value="c" style="--lr-transition-interactive: none">C</lr-radio-button>
      <lr-radio-button checked disabled value="d" style="--lr-transition-interactive: none">D</lr-radio-button>
    </div>`);
    const [radio, disabledRadio, button, disabledButton] = [...wrap.children] as LyraRadio[];
    await Promise.all([radio, disabledRadio, button, disabledButton].map(el => settle(el!)));
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const dot = (el: LyraRadio) => getComputedStyle(part(el, 'dot')).backgroundColor;
      expect(dot(disabledRadio!)).to.not.equal(dot(radio!));
      const fill = (el: LyraRadio) => getComputedStyle(part(el, 'button')).backgroundColor;
      expect(fill(disabledButton!)).to.not.equal(fill(button!));
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('closed-set attributes', () => {
  const groupSets = [
    ['orientation', 'orientation', 'vertical'],
    ['size', 'size', 'm'],
    ['label-display', 'labelDisplay', 'visible'],
    ['label-placement', 'labelPlacement', 'top'],
  ] as const;
  const radioSets = [['appearance', 'appearance', 'default'], ['size', 'size', 'm']] as const;
  for (const [tag, sets] of [['lr-radio-group', groupSets], ['lr-radio', radioSets], ['lr-radio-button', radioSets]] as const) {
    for (const [attribute, property, fallback] of sets) {
      it(`${tag}: replaces an unsupported ${attribute} in markup, setAttribute() and property writes`, async () => {
        const host = await fixture<HTMLDivElement>(`<div><${tag} ${attribute}="bogus"></${tag}></div>`);
        const el = host.firstElementChild as LyraRadio;
        const loose = el as unknown as Record<string, unknown>;
        await settle(el);
        expect([loose[property], el.getAttribute(attribute)], 'markup').to.deep.equal([fallback, fallback]);
        el.setAttribute(attribute, 'still-bogus');
        await settle(el);
        expect([loose[property], el.getAttribute(attribute)], 'setAttribute').to.deep.equal([fallback, fallback]);
        loose[property] = 'bogus';
        expect(loose[property], 'synchronous property readback').to.equal(fallback);
      });
    }
  }

  it('keeps reflecting the declared defaults on a bare element', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-radio-group></lr-radio-group><lr-radio></lr-radio><lr-radio-button></lr-radio-button></div>`);
    const [group, radio, button] = [...host.children] as [LyraRadioGroup, LyraRadio, LyraRadio];
    await Promise.all([settle(group), settle(radio), settle(button)]);
    const read = (el: Element, names: string[]) => names.map(name => el.getAttribute(name));
    expect(read(group, ['size', 'orientation', 'label-display', 'label-placement'])).to.deep.equal(['m', 'vertical', null, null]);
    expect(read(radio, ['size', 'appearance'])).to.deep.equal(['m', 'default']);
    expect(read(button, ['size', 'appearance'])).to.deep.equal(['m', 'default']);
  });
});

describe('lr-radio-group option-slot wrappers and reconnects', () => {
  it('tracks radio availability inside a wrapper with an empty slot attribute', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan"><div slot="">
      <lr-radio value="a">A</lr-radio>
      <lr-radio value="b">B</lr-radio>
    </div></lr-radio-group>`);
    await settle(group);
    const [a, b] = radiosOf(group);
    expect([a, b].map(radio => part(radio!, 'base').getAttribute('tabindex'))).to.deep.equal(['0', '-1']);
    a!.hidden = true;
    await settle(group);
    await settle(b!);
    expect(part(b!, 'base').getAttribute('tabindex')).to.equal('0');
  });

  it('runs one membership sync for requests spread across a reconnect', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-radio-group label="Plan"><lr-radio value="a">A</lr-radio></lr-radio-group></div>`);
    const group = host.querySelector<LyraRadioGroup>('lr-radio-group')!;
    await settle(group);
    const internals = group as unknown as { syncRadios(): void; scheduleMembershipSync(): void };
    let syncs = 0;
    const original = internals.syncRadios.bind(group);
    internals.syncRadios = () => { syncs++; original(); };
    internals.scheduleMembershipSync();
    queueMicrotask(() => internals.scheduleMembershipSync());
    group.remove();
    host.append(group);
    syncs = 0;
    internals.scheduleMembershipSync();
    await aTimeout(0);
    expect(syncs).to.equal(1);
  });
});

describe('lr-radio-group replacement radios', () => {
  it('moves focus from a removed radio to a replacement that has not rendered yet', async () => {
    const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" value="a">
      <lr-radio value="a">A</lr-radio>
      <lr-radio value="b">B</lr-radio>
    </lr-radio-group>`);
    await settle(group);
    const [a] = radiosOf(group);
    await focusByKeyboard(a!);
    const create = (): LyraRadio => {
      const radio = document.createElement('lr-radio');
      radio.value = 'a';
      radio.textContent = 'A again';
      return radio;
    };
    const interim = create();
    const replacement = create();
    a!.replaceWith(interim);
    interim.replaceWith(replacement);
    await waitUntil(() => replacement.matches(':focus-within'), 'focus never reached the replacement', { timeout: 1000 });
  });

  it('does not pull focus back when it moved elsewhere before the replacement rendered', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div><button>outside</button><lr-radio-group label="Plan" value="a">
      <lr-radio value="a">A</lr-radio>
    </lr-radio-group></div>`);
    const group = wrap.querySelector<LyraRadioGroup>('lr-radio-group')!;
    await settle(group);
    const [a] = radiosOf(group);
    await focusByKeyboard(a!);
    const replacement = document.createElement('lr-radio');
    a!.replaceWith(replacement);
    wrap.querySelector('button')!.focus();
    await settle(replacement);
    await settle(group);
    expect(document.activeElement?.localName).to.equal('button');
  });
});

describe('selection requests whose listener moves the control', () => {
  const frames: HTMLIFrameElement[] = [];
  afterEach(() => { for (const frame of frames.splice(0)) frame.remove(); });
  const otherDocument = (): Document => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frames.push(frame);
    return frame.contentDocument!;
  };
  const record = (el: Element): string[] => {
    const seen: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change', 'lr-activate']) el.addEventListener(name, () => seen.push(name));
    return seen;
  };
  const moves = {
    detaches: (el: Element) => el.remove(),
    adopts: (el: Element) => { otherDocument().body.append(el); },
  };
  for (const [name, move] of Object.entries(moves)) {
    it(`lr-radio-group commits nothing when the listener ${name} the group`, async () => {
      const group = await fixture<LyraRadioGroup>(html`<lr-radio-group label="Plan" value="a">
        <lr-radio value="a">A</lr-radio>
        <lr-radio value="b">B</lr-radio>
      </lr-radio-group>`);
      await settle(group);
      const seen = record(group);
      group.addEventListener('lr-change-request', () => move(group), { once: true });
      radiosOf(group)[1]!.click();
      expect(group.value).to.equal('a');
      expect(seen).to.deep.equal([]);
    });

    it(`a standalone lr-radio commits nothing when the listener ${name} it`, async () => {
      const radio = await fixture<LyraRadio>(html`<lr-radio value="a">A</lr-radio>`);
      await settle(radio);
      const seen = record(radio);
      radio.addEventListener('lr-radio-select-request', () => move(radio), { once: true });
      radio.click();
      expect(radio.checked).to.equal(false);
      expect(seen).to.deep.equal([]);
    });
  }

  it('a standalone lr-radio commits nothing when the listener hands it to a group', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-radio value="a">A</lr-radio><lr-radio-group label="Plan"></lr-radio-group></div>`);
    const radio = host.querySelector<LyraRadio>('lr-radio')!;
    const group = host.querySelector<LyraRadioGroup>('lr-radio-group')!;
    await Promise.all([settle(radio), settle(group)]);
    const seen = record(radio);
    radio.addEventListener('lr-radio-select-request', () => group.append(radio), { once: true });
    radio.click();
    expect([radio.checked, group.value]).to.deep.equal([false, '']);
    expect(seen).to.deep.equal([]);
  });
});

describe('pointer paint under a same-task disabled fieldset', () => {
  afterEach(async () => { await resetMouse(); });
  const cases = [
    ['lr-radio', 'circle', false],
    ['lr-radio', 'circle', true],
    ['lr-radio-button', 'button', false],
    ['lr-radio-button', 'button', true],
  ] as const;
  for (const [tag, name, checked] of cases) {
    it(`drops the hover and pressed paint of a ${checked ? 'checked ' : ''}${tag}`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(`<fieldset style="--lr-transition-interactive: none;
        --lr-radio-hover-border-color: rgb(1, 2, 3); --lr-radio-active-border-color: rgb(4, 5, 6);
        --lr-radio-button-hover-bg: rgb(1, 2, 3); --lr-radio-button-active-bg: rgb(4, 5, 6);
        --lr-radio-button-checked-hover-bg: rgb(1, 2, 3); --lr-radio-button-checked-active-bg: rgb(4, 5, 6)"
        ><${tag} value="a" ${checked ? 'checked' : ''}>Option</${tag}></fieldset>`);
      const radio = fieldset.querySelector<LyraRadio>(tag)!;
      await settle(radio);
      const target = part(radio, name);
      const paint = (): string => {
        const style = getComputedStyle(target);
        return name === 'circle' ? style.borderTopColor : style.backgroundColor;
      };
      const resting = paint();
      await hoverUntilMatched(target, 'the option was never hovered');
      await waitUntil(() => paint() === 'rgb(1, 2, 3)', 'the hover paint never applied');
      fieldset.disabled = true;
      expect(paint(), 'hover').to.equal(resting);
      fieldset.disabled = false;
      await settle(radio);
      await sendMouse({ type: 'down' });
      await waitUntil(() => paint() === 'rgb(4, 5, 6)', 'the pressed paint never applied');
      fieldset.disabled = true;
      expect(paint(), 'pressed').to.equal(resting);
    });
  }
});
