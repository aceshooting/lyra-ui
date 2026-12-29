import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-slider.js';
import type { LyraSlider } from '../../lr-slider.js';
import type { LyraSliderMark } from './slider.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function thumb(slider: LyraSlider): HTMLElement {
  return slider.shadowRoot!.querySelector<HTMLElement>('[role="slider"]')!;
}

function descriptions(slider: LyraSlider): readonly Element[] {
  return thumb(slider).ariaDescribedByElements ?? [];
}

function recordEvents(slider: LyraSlider): string[] {
  const events: string[] = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) {
    slider.addEventListener(name, () => events.push(name));
  }
  return events;
}

function pointer(slider: LyraSlider, type: string, ratio: number, init: PointerEventInit = {}): void {
  const track = slider.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
  const rect = track.getBoundingClientRect();
  const event = new PointerEvent(type, {
    bubbles: true,
    pointerId: 17,
    pointerType: 'mouse',
    button: 0,
    clientX: rect.left + rect.width * ratio,
    clientY: rect.top + rect.height / 2,
    ...init,
  });
  if (type === 'pointerdown') track.dispatchEvent(event);
  else window.dispatchEvent(event);
}

function stubCapture(slider: LyraSlider): void {
  // Synthetic pointer events cannot acquire native pointer capture. Only this fixture is stubbed.
  thumb(slider).setPointerCapture = () => {};
}

describe('slider attribute removal', () => {
  for (const [attribute, property, selector] of [
    ['label', 'label', '[part~="label"]'],
    ['hint', 'hint', '[part~="hint"]'],
    ['help-text', 'helpText', '[part~="hint"]'],
    ['error-text', 'errorText', '[part="error"]'],
  ] as const) {
    it(`renders safely after removing ${attribute}, restoring the empty default, and recovers`, async () => {
      const slider = await fixture<LyraSlider>(html`<lr-slider></lr-slider>`);
      slider.setAttribute(attribute, 'Guidance');
      await slider.updateComplete;
      expect(slider.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(false);
      slider.removeAttribute(attribute);
      const error = await slider.updateComplete.then(() => '', (reason: Error) => reason.message);
      expect(error).to.equal('');
      expect(slider[property]).to.equal('');
      expect(slider.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(true);
      slider.setAttribute(attribute, '');
      await slider.updateComplete;
      expect(slider[property]).to.equal('');
      slider.setAttribute(attribute, 'Restored');
      await slider.updateComplete;
      expect(slider.shadowRoot!.querySelector(selector)!.textContent).to.include('Restored');
    });
  }
});

describe('single slider external descriptions', () => {
  it('preserves external identities before local error and hint through live source changes and reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><span id="slider-external">External</span>
        <lr-slider aria-describedby="slider-external missing slider-external" hint="Hint" error-text="Error"></lr-slider>
      </div>
    `);
    const slider = wrapper.querySelector('lr-slider')!;
    const source = wrapper.querySelector('span')!;
    const local = ['slider-error', 'slider-hint'];
    await waitUntil(() => descriptions(slider)[0] === source);
    expect(descriptions(slider).map((el) => el.id)).to.deep.equal([source.id, ...local]);
    source.textContent = 'Changed';
    expect(descriptions(slider)[0]?.textContent).to.equal('Changed');
    const replacement = document.createElement('span');
    replacement.id = source.id;
    replacement.textContent = 'Replacement';
    source.replaceWith(replacement);
    await waitUntil(() => descriptions(slider)[0] === replacement);
    replacement.remove();
    await waitUntil(() => descriptions(slider).length === 2);
    wrapper.prepend(replacement);
    await waitUntil(() => descriptions(slider)[0] === replacement);
    replacement.id = 'renamed-description';
    await waitUntil(() => descriptions(slider).length === 2);
    slider.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => descriptions(slider)[0] === replacement);
    slider.hint = '';
    await slider.updateComplete;
    await waitUntil(() => descriptions(slider).length === 2);
    expect(descriptions(slider).map((el) => el.id)).to.deep.equal([replacement.id, 'slider-error']);
    slider.removeAttribute('aria-describedby');
    await waitUntil(() => descriptions(slider).length === 1);
    slider.remove();
    slider.setAttribute('aria-describedby', replacement.id);
    wrapper.append(slider);
    await waitUntil(() => descriptions(slider)[0] === replacement);
  });

  it('resolves within the current host shadow root and adopted document', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe></div>`);
    const scope = document.createElement('div');
    wrapper.append(scope);
    const root = scope.attachShadow({ mode: 'open' });
    root.innerHTML = '<span id="scoped-slider-description">Scoped</span><lr-slider aria-describedby="scoped-slider-description"></lr-slider>';
    const slider = root.querySelector('lr-slider')!;
    await slider.updateComplete;
    await waitUntil(() => descriptions(slider)[0] === root.querySelector('span'));
    const targetDocument = wrapper.querySelector('iframe')!.contentDocument!;
    const targetDescription = targetDocument.createElement('span');
    targetDescription.id = 'scoped-slider-description';
    targetDescription.textContent = 'Adopted';
    targetDocument.body.append(targetDescription, slider);
    await waitUntil(() => descriptions(slider)[0] === targetDescription);
    expect(descriptions(slider).length).to.equal(1);
  });
});

describe('slider terminal events', () => {
  it('releases native capture and retires dragging when disabled before mouse release', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20" style="inline-size: 300px"></lr-slider>`);
    const events = recordEvents(slider);
    const target = thumb(slider);
    const track = slider.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
    try {
      await hoverUntilMatched(target, 'slider thumb did not receive hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => slider.matches(':state(dragging)'));
      const rect = track.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width * 0.8), Math.round(rect.top + rect.height / 2)] });
      await waitUntil(() => slider.value > 20);
      const live = slider.value;
      slider.disabled = true;
      await waitUntil(() => !slider.matches(':state(dragging)'));
      await sendMouse({ type: 'up' });
      expect(slider.value).to.equal(live);
      expect(events.filter((name) => name === 'change' || name === 'lr-change')).to.deep.equal([]);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('keeps form data at the last live point when a fieldset disables a captured drag before another move', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset>
      <lr-slider name="allocation" value="20" style="inline-size: 300px"></lr-slider>
    </fieldset></form>`);
    const fieldset = form.querySelector('fieldset')!;
    const slider = form.querySelector<LyraSlider>('lr-slider')!;
    const events = recordEvents(slider);
    const track = slider.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
    const rect = track.getBoundingClientRect();
    const point = (ratio: number): [number, number] => [
      Math.round(rect.left + rect.width * ratio), Math.round(rect.top + rect.height / 2),
    ];
    try {
      await hoverUntilMatched(thumb(slider), 'slider thumb did not receive hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => slider.matches(':state(dragging)'));
      await sendMouse({ type: 'move', position: point(0.6) });
      await waitUntil(() => slider.value > 20);
      const live = slider.value;
      const liveEvents = [...events];
      expect(new FormData(form).get('allocation')).to.equal(String(live));
      fieldset.disabled = true;
      await sendMouse({ type: 'move', position: point(0.9) });
      expect(new FormData(form).get('allocation')).to.equal(null);
      fieldset.disabled = false;
      await sendMouse({ type: 'move', position: point(0.2) });
      await sendMouse({ type: 'up' });
      expect(slider.value).to.equal(live);
      expect(new FormData(form).get('allocation')).to.equal(String(live));
      expect(events).to.deep.equal(liveEvents);
      expect(slider.matches(':state(dragging)')).to.equal(false);
    } finally {
      await resetMouse();
    }
  });

  for (const change of ['orientation', 'size', 'direction', 'inherited direction', 'immediate release', 'immediate move'] as const) {
    it(`retires a drag when the ${change} changes and accepts the next pointer`, async () => {
      const parent = await fixture<HTMLDivElement>(html`<div dir="ltr">
        <lr-slider value="20" style="inline-size: 300px"></lr-slider>
      </div>`);
      const slider = parent.querySelector('lr-slider')!;
      await slider.updateComplete;
      stubCapture(slider);
      const events = recordEvents(slider);
      pointer(slider, 'pointerdown', 0.7);
      const live = slider.value;
      expect(live).to.be.greaterThan(60);
      expect(slider.matches(':state(dragging)')).to.equal(true);
      if (change === 'orientation') slider.orientation = 'vertical';
      else if (change === 'size') slider.size = 'l';
      else if (change === 'direction') slider.dir = 'rtl';
      else parent.dir = 'rtl';
      if (change === 'immediate move' || change === 'immediate release') {
        if (change === 'immediate move') pointer(slider, 'pointermove', 0.1, { buttons: 1 });
        pointer(slider, 'pointerup', 0.1);
      } else if (change === 'inherited direction') {
        await waitUntil(() => !slider.matches(':state(dragging)'), 'ancestor direction change');
      } else {
        await slider.updateComplete;
      }
      pointer(slider, 'pointermove', 0.1, { buttons: 0 });
      pointer(slider, 'pointerup', 0.1);
      expect(slider.value).to.equal(live);
      expect(events).to.deep.equal(['input', 'lr-input']);
      expect(slider.matches(':state(dragging)')).to.equal(false);

      events.length = 0;
      stubCapture(slider);
      pointer(slider, 'pointerdown', 0.15);
      pointer(slider, 'pointerup', 0.15);
      expect(slider.value).not.to.equal(live);
      expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    });
  }

  it('keeps a drag through unchanged geometry and a live value update', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20" style="inline-size: 300px"></lr-slider>`);
    stubCapture(slider);
    const events = recordEvents(slider);
    pointer(slider, 'pointerdown', 0.4);
    slider.orientation = 'horizontal';
    slider.size = 'm';
    slider.dir = 'ltr';
    slider.value = 25;
    await slider.updateComplete;
    expect(slider.matches(':state(dragging)')).to.equal(true);
    pointer(slider, 'pointermove', 0.8, { buttons: 1 });
    pointer(slider, 'pointerup', 0.8);
    expect(slider.value).to.be.greaterThan(70);
    expect(events).to.deep.equal(['input', 'lr-input', 'input', 'lr-input', 'change', 'lr-change']);
  });

  for (const channel of ['disabled', 'readonly'] as const) {
    it(`does not revive a pointer after ${channel} toggles back before release`, async () => {
      const slider = await fixture<LyraSlider>(html`<lr-slider value="20" style="inline-size: 300px"></lr-slider>`);
      stubCapture(slider);
      const events = recordEvents(slider);
      pointer(slider, 'pointerdown', 0.7);
      const live = slider.value;
      slider[channel] = true;
      slider[channel] = false;
      pointer(slider, 'pointermove', 0.9);
      pointer(slider, 'pointerup', 0.9);
      expect(slider.value).to.equal(live);
      expect(events).to.deep.equal(['input', 'lr-input']);
    });
  }

  for (const channel of ['disabled-property', 'disabled-attribute', 'fieldset', 'readonly-property', 'readonly-attribute'] as const) {
    for (const settle of [false, true]) {
      it(`cancels a changed pointer on ${channel} before release (settled=${settle})`, async () => {
        const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-slider value="20" style="inline-size: 300px"></lr-slider></fieldset>`);
        const slider = fieldset.querySelector('lr-slider')!;
        stubCapture(slider);
        const events = recordEvents(slider);
        pointer(slider, 'pointerdown', 0.7);
        const live = slider.value;
        expect(live).to.be.greaterThan(20);
        if (channel === 'fieldset') fieldset.disabled = true;
        else if (channel === 'disabled-property') slider.disabled = true;
        else if (channel === 'readonly-property') slider.readonly = true;
        else slider.setAttribute(channel === 'disabled-attribute' ? 'disabled' : 'readonly', '');
        if (settle) await slider.updateComplete;
        pointer(slider, 'pointerup', 0.7);
        expect(slider.value).to.equal(live);
        expect(events).to.deep.equal(['input', 'lr-input']);
        fieldset.disabled = false;
        slider.disabled = false;
        slider.readonly = false;
        await slider.updateComplete;
        pointer(slider, 'pointermove', 0.9);
        pointer(slider, 'pointerup', 0.9);
        expect(slider.value).to.equal(live);
        expect(events).to.deep.equal(['input', 'lr-input']);
      });
    }
  }

  it('commits an enabled changed keyboard sequence once on ordinary blur', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-slider value="20"></lr-slider><button>Next</button></div>`);
    const slider = wrapper.querySelector('lr-slider')!;
    const events = recordEvents(slider);
    slider.focus();
    thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    wrapper.querySelector('button')!.focus();
    expect(slider.value).to.equal(21);
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    thumb(slider).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    expect(events.length).to.equal(4);
  });

  it('does not revive a disabled keyboard sequence after re-enabling and blur', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20"></lr-slider>`);
    const events = recordEvents(slider);
    slider.focus();
    thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    slider.disabled = true;
    slider.disabled = false;
    slider.blur();
    thumb(slider).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(events).to.deep.equal(['input', 'lr-input']);
  });

  it('does not commit a keyboard sequence canceled inside its live input notification', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20"></lr-slider>`);
    const events = recordEvents(slider);
    slider.addEventListener('lr-input', () => { slider.disabled = true; });
    slider.focus();
    thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    slider.disabled = false;
    slider.blur();
    thumb(slider).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(events).to.deep.equal(['input', 'lr-input']);
  });

  it('aborts an active pointer drag when the owning form resets', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-slider name="amount" value="20" style="inline-size: 300px"></lr-slider></form>`);
    const slider = form.querySelector('lr-slider')!;
    stubCapture(slider);
    pointer(slider, 'pointerdown', 0.7);
    expect(slider.value).to.be.greaterThan(20);
    expect(slider.matches(':state(dragging)')).to.equal(true);
    const afterReset = recordEvents(slider);
    form.reset();
    await slider.updateComplete;
    expect(slider.value).to.equal(20);
    expect(slider.matches(':state(dragging)')).to.equal(false);
    pointer(slider, 'pointermove', 0.9);
    pointer(slider, 'pointerup', 0.9);
    expect(slider.value).to.equal(20);
    expect(afterReset).to.deep.equal([]);
  });

  it('keeps the native first-legend exception interactive', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset disabled><legend><lr-slider value="20"></lr-slider></legend></fieldset>`);
    const slider = fieldset.querySelector('lr-slider')!;
    const events = recordEvents(slider);
    slider.focus();
    thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    thumb(slider).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
    expect(slider.value).to.equal(21);
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });
});

describe('slider pointer buttons', () => {
  for (const button of [1, 2]) {
    for (const start of ['track', 'thumb']) {
      it(`ignores mouse button ${button} on the ${start}`, async () => {
        const slider = await fixture<LyraSlider>(html`<lr-slider value="20" style="inline-size: 300px"></lr-slider>`);
        stubCapture(slider);
        const events = recordEvents(slider);
        if (start === 'track') pointer(slider, 'pointerdown', 0.7, { button });
        else thumb(slider).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 17, pointerType: 'mouse', button, bubbles: true }));
        pointer(slider, 'pointermove', 0.9, { button });
        pointer(slider, 'pointerup', 0.9, { button });
        expect(slider.value).to.equal(20);
        expect(events).to.deep.equal([]);
      });
    }
  }
  for (const pointerType of ['mouse', 'touch', 'pen']) {
    it(`retains primary-button ${pointerType} interaction without requiring isPrimary`, async () => {
      const slider = await fixture<LyraSlider>(html`<lr-slider value="20" style="inline-size: 300px"></lr-slider>`);
      stubCapture(slider);
      const events = recordEvents(slider);
      pointer(slider, 'pointerdown', 0.7, { pointerType, isPrimary: false });
      pointer(slider, 'pointerup', 0.7, { pointerType, isPrimary: false });
      expect(slider.value).to.be.greaterThan(20);
      expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    });
  }
});

describe('slider validity exposure', () => {
  it('exposes visible error chrome as aria-invalid', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider error-text="Too high"></lr-slider>`);
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('true');
  });

  it('exposes a custom error only once the user has interacted', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20"></lr-slider>`);
    slider.setCustomValidity('Rejected');
    await slider.updateComplete;
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('false');
    thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await slider.updateComplete;
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('true');
  });

  it('does not count the blur a fieldset disable forces as interaction', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-slider value="20"></lr-slider></fieldset>`);
    const slider = fieldset.querySelector('lr-slider')!;
    slider.setCustomValidity('Rejected');
    thumb(slider).focus();
    fieldset.disabled = true;
    fieldset.disabled = false;
    await slider.updateComplete;
    expect(slider.matches(':state(user-invalid)')).to.equal(false);
  });

  it('does not count the thumb swap of a range-mode switch as interaction', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider value="20"></lr-slider>`);
    slider.setCustomValidity('Rejected');
    await focusByKeyboard(thumb(slider));
    slider.range = true;
    await slider.updateComplete;
    await waitUntil(() => slider.shadowRoot!.activeElement?.matches('[part~="thumb-min"]') ?? false, 'focus follows to the min thumb');
    expect(slider.matches(':state(user-invalid)')).to.equal(false);
  });
});

describe('slider unstepped mode', () => {
  for (const attribute of ['step="0"', 'step="any"']) {
    it(`moves by a hundredth of the span with the arrow and page keys (${attribute})`, async () => {
      const slider = await fixture<LyraSlider>(`<lr-slider min="0" max="50" value="20" ${attribute}></lr-slider>`);
      const press = (key: string): void => {
        thumb(slider).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      };
      press('ArrowRight');
      expect(slider.valueAsNumber).to.equal(20.5);
      press('PageUp');
      expect(slider.valueAsNumber).to.equal(25.5);
      press('ArrowLeft');
      press('PageDown');
      expect(slider.valueAsNumber).to.equal(20);
    });
  }
});

describe('slider tooltip placement', () => {
  for (const orientation of ['horizontal', 'vertical'] as const) {
    for (const direction of ['ltr', 'rtl']) {
      it(`keeps every ${orientation} bubble clear of the thumb and centred on it in ${direction}`, async () => {
        const wrapper = await fixture<HTMLElement>(`<div dir="${direction}" style="inline-size: 300px; padding: 80px"><lr-slider orientation="${orientation}" with-tooltip value="40" aria-label="Level"></lr-slider></div>`);
        const slider = wrapper.querySelector<LyraSlider>('lr-slider')!;
        await focusByKeyboard(thumb(slider));
        for (const placement of ['top', 'bottom', 'left', 'right'] as const) {
          slider.tooltipPlacement = placement;
          await slider.updateComplete;
          const handle = thumb(slider).getBoundingClientRect();
          const bubble = slider.shadowRoot!.querySelector<HTMLElement>('[part~="tooltip"]')!.getBoundingClientRect();
          const gap = {
            top: handle.top - bubble.bottom,
            bottom: bubble.top - handle.bottom,
            left: handle.left - bubble.right,
            right: bubble.left - handle.right,
          }[placement];
          const offCentre = placement === 'top' || placement === 'bottom'
            ? (bubble.left + bubble.right - handle.left - handle.right) / 2
            : (bubble.top + bubble.bottom - handle.top - handle.bottom) / 2;
          expect(gap, `${placement} gap`).to.be.within(-0.5, 20);
          expect(Math.abs(offCentre), `${placement} centring`).to.be.below(1);
        }
      });
    }
  }
});

describe('slider edge cases', () => {
  it('keeps the range defaults for blank min-value and max-value attributes, through a reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-slider range min-value="" max-value=" " aria-label="Window"></lr-slider></form>`);
    const slider = form.querySelector('lr-slider')!;
    expect([slider.minValue, slider.maxValue]).to.deep.equal([0, 50]);
    form.reset();
    expect([slider.minValue, slider.maxValue]).to.deep.equal([0, 50]);
  });

  it('drops aria-invalid while disabled or readonly keeps a retained custom error', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    slider.setCustomValidity('Rejected');
    slider.reportValidity();
    await slider.updateComplete;
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('true');
    slider.disabled = true;
    await slider.updateComplete;
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('false');
    slider.disabled = false;
    slider.readonly = true;
    await slider.updateComplete;
    expect(thumb(slider).getAttribute('aria-invalid')).to.equal('false');
  });

  it('retreats for a non-finite stepDown() count, mirroring stepUp()', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider min="0" max="100" step="5" value="50" aria-label="Level"></lr-slider>`);
    slider.stepDown(Number.NaN);
    expect(slider.value).to.equal(45);
    slider.stepDown(Number.POSITIVE_INFINITY);
    expect(slider.value).to.equal(40);
  });

  it('renders without marks from a revoked array and skips accessor-backed marks', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    const { proxy, revoke } = Proxy.revocable<LyraSliderMark[]>([{ value: 10 }], {});
    revoke();
    slider.marks = proxy;
    const failure = await slider.updateComplete.then(() => '', (reason: Error) => reason.message);
    expect(failure).to.equal('');
    expect(slider.shadowRoot!.querySelector('[part="marks"]') === null).to.equal(true);
    const hostile = { get value(): number { throw new Error('hostile mark'); } } as LyraSliderMark;
    slider.marks = [{ value: 20 }, hostile];
    await slider.updateComplete;
    expect(slider.shadowRoot!.querySelectorAll('[part="mark"]').length).to.equal(1);
  });

  it('leaves focus alone when an input listener disables the slider during a track press', async () => {
    const slider = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    stubCapture(slider);
    slider.addEventListener('input', () => { slider.disabled = true; }, { once: true });
    pointer(slider, 'pointerdown', 0.8);
    expect(slider.shadowRoot!.activeElement === null).to.equal(true);
    pointer(slider, 'pointerup', 0.8);
  });

  it('replaces the dropped hover ring with a system-color handle border under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const wrapper = await fixture<HTMLElement>(html`<div style="padding: 40px"><div id="highlight" style="background-color: Highlight"></div><lr-slider value="40" aria-label="Level"></lr-slider></div>`);
      const handle = thumb(wrapper.querySelector('lr-slider')!);
      const highlight = getComputedStyle(wrapper.querySelector('#highlight')!).backgroundColor;
      await hoverUntilMatched(handle, 'slider thumb should receive hover');
      await waitUntil(() => getComputedStyle(handle).borderTopColor === highlight, 'hovered handle border');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('paints track, indicator, thumb, and tooltip with system colors under forced colors', async () => {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) return;
      const wrapper = await fixture<HTMLElement>(html`<div style="padding: 40px">
        <div id="CanvasText" style="forced-color-adjust: none; background-color: CanvasText; border-color: CanvasText"></div>
        <div id="Highlight" style="forced-color-adjust: none; background-color: Highlight"></div>
        <div id="Canvas" style="forced-color-adjust: none; background-color: Canvas"></div>
        <div id="ButtonText" style="forced-color-adjust: none; background-color: ButtonText"></div>
        <div id="GrayText" style="forced-color-adjust: none; background-color: GrayText"></div>
        <lr-slider value="40" with-tooltip aria-label="Level" style="--lr-transition-interactive: none"></lr-slider>
      </div>`);
      const slider = wrapper.querySelector<LyraSlider>('lr-slider')!;
      const system = (id: string) => getComputedStyle(wrapper.querySelector(`#${id}`)!).backgroundColor;
      const track = slider.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
      const indicator = slider.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!;
      const handle = thumb(slider);
      const tooltip = slider.shadowRoot!.querySelector<HTMLElement>('[part~="tooltip"]')!;
      expect(getComputedStyle(track).backgroundColor).to.equal(system('CanvasText'));
      expect(getComputedStyle(indicator).backgroundColor).to.equal(system('Highlight'));
      expect(getComputedStyle(handle).backgroundColor).to.equal(system('Canvas'));
      expect(getComputedStyle(handle).borderTopColor).to.equal(system('ButtonText'));
      expect(getComputedStyle(tooltip).borderTopStyle).to.equal('solid');
      expect(getComputedStyle(tooltip).borderTopColor).to.equal(system('CanvasText'));

      slider.disabled = true;
      await slider.updateComplete;
      expect(getComputedStyle(indicator).backgroundColor).to.equal(system('GrayText'));
      expect(getComputedStyle(handle).borderTopColor).to.equal(system('GrayText'));
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('slider visible error chrome', () => {
  it('exposes error-text and the error slot as aria-invalid on the thumb', async () => {
    const text = await fixture<LyraSlider>(html`<lr-slider aria-label="Level" error-text="Too high"></lr-slider>`);
    expect(thumb(text).getAttribute('aria-invalid')).to.equal('true');
    const slotted = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"><span slot="error">Too high</span></lr-slider>`);
    await waitUntil(() => thumb(slotted).getAttribute('aria-invalid') === 'true');
    const clean = await fixture<LyraSlider>(html`<lr-slider aria-label="Level"></lr-slider>`);
    expect(thumb(clean).getAttribute('aria-invalid')).to.equal('false');
  });
});
