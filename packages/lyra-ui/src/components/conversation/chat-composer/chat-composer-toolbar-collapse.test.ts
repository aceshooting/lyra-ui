import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-button.js';
import '../../lr-option.js';
import '../../lr-popover.js';
import '../../lr-select.js';
import '../../lr-toggle.js';
import '../../lr-chat-composer.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraPopover } from '../../lr-popover.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraToggle } from '../../lr-toggle.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

customElements.define('composer-test-meter', class extends HTMLElement {});

const LABELS = ['Search the web', 'Add a document', 'Change the style', 'Read aloud'];
const icon = () => html`<svg slot="start" width="16" height="16" aria-hidden="true"></svg>`;

const part = (el: LyraChatComposer, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const more = (el: LyraChatComposer): HTMLButtonElement => part(el, 'toolbar-overflow-button') as HTMLButtonElement;
const controls = (el: LyraChatComposer): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('lr-button, lr-toggle')];
const folded = (el: LyraChatComposer): number => controls(el).filter(control => control.slot === 'toolbar-overflow').length;
const compact = (el: LyraChatComposer): number => controls(el).filter(control => control.hasAttribute('data-compact')).length;

async function settle(): Promise<void> {
  for (let frame = 0; frame < 4; frame++) await nextFrame();
}
async function resize(el: LyraChatComposer, width: number): Promise<void> {
  el.style.inlineSize = `${width}px`;
  await settle();
}
async function composer(width: number, { overflow = 'collapse', dir = 'ltr', placement = 'above' } = {}): Promise<LyraChatComposer> {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer
    lang="en" dir=${dir} actions-layout="below" toolbar-placement=${placement} toolbar-overflow=${overflow}
    style=${`display: block; inline-size: ${width}px`}
  >${LABELS.map((label, index) => index === 1
    ? html`<lr-toggle slot="toolbar">${icon()}${label}</lr-toggle>`
    : html`<lr-button slot="toolbar">${icon()}${label}</lr-button>`)}</lr-chat-composer>`);
  await settle();
  return el;
}
function expectOneRow(el: LyraChatComposer): void {
  const toolbar = part(el, 'toolbar').getBoundingClientRect();
  const shown = controls(el).filter(control => control.slot === 'toolbar');
  const boxes = [...shown, ...(folded(el) ? [more(el)] : [])].map(item => item.getBoundingClientRect());
  for (const box of boxes) {
    expect(box.width, 'displayed').to.be.greaterThan(0);
    expect(box.left, 'inside at the left').to.be.at.least(toolbar.left - 1);
    expect(box.right, 'inside at the right').to.be.at.most(toolbar.right + 1);
    expect(Math.abs(box.top + box.bottom - boxes[0]!.top - boxes[0]!.bottom), 'on one row').to.be.lessThan(3);
  }
}

describe('lr-chat-composer toolbar-overflow', () => {
  afterEach(resetMouse);

  it('changes nothing unless it is set', async () => {
    const el = await composer(160, { overflow: 'wrap' });
    expect(el.toolbarOverflow).to.equal('wrap');
    expect([folded(el), compact(el), more(el) === null]).to.deep.equal([0, 0, true]);
    expect(getComputedStyle(part(el, 'toolbar')).flexWrap).to.equal('wrap');
    const plain = await fixture<LyraChatComposer>(html`<lr-chat-composer></lr-chat-composer>`);
    expect([plain.hasAttribute('toolbar-overflow'), plain.hasAttribute('chips-placement')]).to.deep.equal([false, false]);
    expect(getComputedStyle(plain.shadowRoot!.querySelector('.field')!).display, 'no box of its own').to.equal('contents');
    expect(part(plain, 'chips').parentElement === part(plain, 'base'), 'chips above the row').to.equal(true);
    el.setAttribute('toolbar-overflow', 'unknown');
    expect(el.toolbarOverflow).to.equal('wrap');
  });

  for (const placement of ['above', 'actions']) {
    for (const dir of ['ltr', 'rtl']) {
      it(`goes from full to compact to folded controls and back (${placement}, ${dir})`, async () => {
        const el = await composer(1000, { placement, dir });
        const before = controls(el);
        expect([compact(el), folded(el)]).to.deep.equal([0, 0]);
        expect(getComputedStyle(more(el)).visibility).to.equal('hidden');
        await resize(el, 320);
        expect([compact(el), folded(el)], 'icons fit at 320 px').to.deep.equal([4, 0]);
        expectOneRow(el);
        await resize(el, placement === 'above' ? 140 : 190);
        expect(folded(el)).to.be.within(1, 3);
        expect(getComputedStyle(more(el)).visibility).to.equal('visible');
        expectOneRow(el);
        expect(part(el, 'action-button').getBoundingClientRect().width).to.be.greaterThan(0);
        await resize(el, 1000);
        expect([compact(el), folded(el)]).to.deep.equal([0, 0]);
        expect(controls(el).every((control, index) => control === before[index]), 'the same elements').to.equal(true);
        expectOneRow(el);
      });
    }
  }

  it('keeps the name of a control that shows only its icon', async () => {
    const el = await composer(320);
    for (const control of controls(el)) {
      const label = control.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      expect(label.getBoundingClientRect().width).to.be.at.most(1);
      expect([getComputedStyle(label).display === 'none', getComputedStyle(label).visibility]).to.deep.equal([false, 'visible']);
    }
    await expect(el).to.be.accessible();
  });

  it('settles at every width instead of switching back and forth', async () => {
    const el = await composer(1000);
    let moves = 0;
    const observer = new MutationObserver(records => { moves += records.length; });
    observer.observe(el, { subtree: true, attributeFilter: ['slot', 'data-compact'] });
    for (let width = 420; width > 120; width -= 23) {
      await resize(el, width);
      expectOneRow(el);
      moves = 0;
      await settle();
      expect(moves, `quiet at ${width}px`).to.equal(0);
    }
    observer.disconnect();
  });

  it('opens the folded controls beside the button and closes on Escape and on a press outside', async () => {
    const el = await composer(140);
    const last = controls(el).at(-1)!;
    let presses = 0;
    last.addEventListener('click', () => { presses += 1; });
    expect(last.getBoundingClientRect().width).to.equal(0);
    await focusByKeyboard(more(el));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => last.getBoundingClientRect().width > 0 && getComputedStyle(last).visibility === 'visible');
    expect([more(el).getAttribute('aria-expanded'), last.hasAttribute('data-compact')]).to.deep.equal(['true', false]);
    await expect(el).to.be.accessible();
    last.click();
    expect(presses).to.equal(1);
    last.focus();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => more(el).getAttribute('aria-expanded') === 'false');
    await waitUntil(() => el.shadowRoot!.activeElement === more(el), 'the focus is back on the button');
    more(el).click();
    await waitUntil(() => last.getBoundingClientRect().width > 0);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => more(el).getAttribute('aria-expanded') === 'false');
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`keeps the state and the focus of controls that move, and reaches them by keyboard (${dir})`, async () => {
      const el = await composer(1000, { dir });
      const field = document.createElement('input');
      field.slot = 'toolbar';
      field.setAttribute('aria-label', 'Limit');
      el.append(field);
      const toggle = controls(el)[1] as LyraToggle;
      toggle.pressed = true;
      field.value = '25';
      field.focus();
      await resize(el, 110);
      expect([toggle.slot, field.slot]).to.deep.equal(['toolbar-overflow', 'toolbar-overflow']);
      await waitUntil(() => el.shadowRoot!.activeElement === more(el), 'the button takes the focus');

      await sendKeys({ press: 'Enter' });
      await waitUntil(() => field.getBoundingClientRect().width > 0 && getComputedStyle(field).visibility === 'visible');
      for (let presses = 0; presses < 6 && document.activeElement !== field; presses++) await sendKeys({ press: 'Tab' });
      expect(document.activeElement === field, 'Tab reaches the folded field').to.equal(true);
      const popup = part(el, 'toolbar-overflow-popup').getBoundingClientRect();
      expect([popup.left >= -1, popup.right <= innerWidth + 1], 'the popup is in view').to.deep.equal([true, true]);

      await resize(el, 1000);
      expect([toggle.slot, field.slot]).to.deep.equal(['toolbar', 'toolbar']);
      await waitUntil(() => document.activeElement === field, 'the focus moves with the control');
      expect([toggle.pressed, field.value]).to.deep.equal([true, '25']);

      await resize(el, 110);
      await waitUntil(() => el.shadowRoot!.activeElement === more(el));
      await resize(el, 1000);
      await waitUntil(() => document.activeElement === field, 'the last control takes over from the button');
    });
  }

  it('follows added and removed controls and gives every control its slot back', async () => {
    const el = await composer(320);
    const extra = document.createElement('button');
    extra.slot = 'toolbar';
    extra.textContent = 'A control with a long label of its own';
    el.append(extra);
    await waitUntil(() => extra.slot === 'toolbar-overflow');
    extra.remove();
    await waitUntil(() => extra.slot === 'toolbar' && !extra.hasAttribute('data-compact'));
    await resize(el, 140);
    expect(folded(el)).to.be.greaterThan(0);
    el.toolbarOverflow = 'wrap';
    await settle();
    expect([compact(el), folded(el), more(el) === null]).to.deep.equal([0, 0, true]);
    el.toolbarOverflow = 'collapse';
    await settle();
    expect(folded(el)).to.be.greaterThan(0);
  });

  for (const by of ['composer', 'fieldset']) {
    it(`closes the popup when the ${by} is disabled`, async () => {
      const el = await composer(140);
      const fieldset = document.createElement('fieldset');
      el.before(fieldset);
      fieldset.append(el);
      await settle();
      more(el).click();
      const last = controls(el).at(-1)!;
      await waitUntil(() => last.getBoundingClientRect().width > 0);
      if (by === 'composer') el.disabled = true;
      else fieldset.disabled = true;
      await settle();
      expect([more(el).getAttribute('aria-expanded'), last.getBoundingClientRect().width]).to.deep.equal(['false', 0]);
      el.disabled = fieldset.disabled = false;
      await settle();
      expect(more(el).getAttribute('aria-expanded'), 'it stays closed').to.equal('false');
    });
  }

  for (const slot of [undefined, 'toolbar']) {
    it(`hands the focus of its popup on when it is disabled, ${slot ? 'to a control on the row' : 'to the page around it'}`, async () => {
      const el = await composer(140);
      const after = document.createElement('button');
      after.textContent = 'After';
      el.after(after);
      await settle();
      more(el).click();
      const last = controls(el).at(-1)!;
      await waitUntil(() => last.getBoundingClientRect().width > 0 && getComputedStyle(last).visibility === 'visible');
      last.focus();
      const row = controls(el).filter(control => control.slot === 'toolbar');
      if (!slot) for (const control of row) (control as LyraElement & { disabled: boolean }).disabled = true;
      await settle();
      expect(document.activeElement === last).to.equal(true);
      el.disabled = true;
      const heir = slot ? row.at(-1)! : after;
      await waitUntil(() => document.activeElement === heir, 'the focus is not lost');
      after.remove();
    });
  }

  it('moves the focus of a removed control to the next one, the previous one or the text field', async () => {
    const el = await composer(20);
    await focusByKeyboard(more(el));
    await sendKeys({ press: 'Enter' });
    const [first, second, third, last] = controls(el);
    await waitUntil(() => last!.getBoundingClientRect().width > 0 && getComputedStyle(last!).visibility === 'visible');
    second!.focus();
    for (const [removed, heir] of [[second, third], [third, last], [last, first]]) {
      expect(document.activeElement === removed, `${removed!.textContent} has the focus`).to.equal(true);
      removed!.remove();
      await waitUntil(() => document.activeElement === heir, `${heir!.textContent} takes over`);
      await settle();
    }
    first!.remove();
    await waitUntil(() => el.shadowRoot!.activeElement === part(el, 'textarea'), 'the text field takes over');
  });

  it('keeps the focus when it stops or starts to collapse', async () => {
    const el = await composer(140);
    const last = controls(el).at(-1)!;
    await focusByKeyboard(more(el));
    el.toolbarOverflow = 'wrap';
    await waitUntil(() => document.activeElement === last, 'the last control takes over from the button');
    el.toolbarOverflow = 'collapse';
    await waitUntil(() => el.shadowRoot!.activeElement === more(el), 'the button takes over from a folded control');
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => last.getBoundingClientRect().width > 0 && getComputedStyle(last).visibility === 'visible');
    last.focus();
    el.toolbarOverflow = 'wrap';
    await settle();
    await waitUntil(() => document.activeElement === last, 'the control in the popup keeps it');
  });

  it('takes back no focus that the reader gave up', async () => {
    const el = await composer(1000);
    const last = controls(el).at(-1)!;
    last.focus();
    last.blur();
    await settle();
    last.remove();
    await resize(el, 140);
    expect(document.activeElement === document.body).to.equal(true);
  });

  it('does not scroll a row of low controls because of the button that is not shown', async () => {
    const el = await fixture<LyraChatComposer>(html`<lr-chat-composer
      actions-layout="below" toolbar-placement="actions" toolbar-overflow="collapse"
      style="display: block; inline-size: 600px; --lr-icon-button-size: 60px"
    ><composer-test-meter slot="toolbar" style="display: inline-block; inline-size: 60px; block-size: 20px"></composer-test-meter></lr-chat-composer>`);
    await settle();
    const toolbar = part(el, 'toolbar');
    expect(getComputedStyle(more(el)).visibility).to.equal('hidden');
    expect(toolbar.scrollHeight - toolbar.clientHeight).to.be.at.most(1);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`folds a select, a wrapped control and a custom element around forwarded content that stays (${dir})`, async () => {
      const page = await fixture<HTMLElement>(html`<div dir=${dir} lang="en"><lr-popover slot="extra"
        ><lr-button slot="trigger">A research model with extended reasoning and a long name</lr-button><p>About the model</p></lr-popover></div>`);
      page.attachShadow({ mode: 'open' }).innerHTML = `<lr-chat-composer actions-layout="below" toolbar-placement="actions"
          toolbar-overflow="collapse" style="display: block; inline-size: 1400px">
        <slot name="extra" slot="toolbar"></slot>
        <lr-select slot="toolbar" aria-label="Policy" style="inline-size: 160px"><lr-option value="a">Ask first</lr-option><lr-option value="b">Allow</lr-option></lr-select>
        <span slot="toolbar"><lr-popover><button slot="trigger">Handling</button><button>Private</button></lr-popover></span>
        <composer-test-meter slot="toolbar" style="display: inline-block; inline-size: 60px; block-size: 20px"></composer-test-meter>
      </lr-chat-composer>`;
      const el = page.shadowRoot!.querySelector<LyraChatComposer>('lr-chat-composer')!;
      const [forwarded, select, wrapped, meter] = [...el.children] as [HTMLSlotElement, LyraSelect, HTMLElement, HTMLElement];
      const pill = page.querySelector('lr-button')!;
      const slots = (): string[] => [forwarded, select, wrapped, meter].map(control => control.slot);
      const inRow = (box: DOMRect): boolean => {
        const toolbar = part(el, 'toolbar').getBoundingClientRect();
        return box.left >= toolbar.left - 1 && box.right <= toolbar.right + 1;
      };
      await settle();
      expect(slots()).to.deep.equal(['toolbar', 'toolbar', 'toolbar', 'toolbar']);
      const full = pill.getBoundingClientRect();

      await resize(el, 320);
      expect(slots(), 'only the forwarded content stays').to.deep.equal(['toolbar', 'toolbar-overflow', 'toolbar-overflow', 'toolbar-overflow']);
      expect(page.querySelector('lr-popover')!.slot, 'its slot of the page').to.equal('extra');
      const short = pill.getBoundingClientRect();
      expect(short.width, 'the pill gets shorter').to.be.within(24, full.width - 1);
      expect(short.height, 'and keeps one line').to.be.closeTo(full.height, 1);
      expect([inRow(short), inRow(more(el).getBoundingClientRect())]).to.deep.equal([true, true]);
      expect(part(el, 'toolbar').scrollWidth).to.be.at.most(part(el, 'toolbar').clientWidth + 1);

      const expanded = (): string | null => more(el).getAttribute('aria-expanded');
      more(el).click();
      await waitUntil(() => expanded() === 'true' && getComputedStyle(select).visibility === 'visible' && select.getBoundingClientRect().width > 0);
      await expect(el).to.be.accessible();
      const press = async (target: Element, key: string): Promise<void> => {
        const centre = (): [number, number] => {
          const { x, y, width, height } = target.getBoundingClientRect();
          return [Math.round(x + width / 2), Math.round(y + height / 2)];
        };
        // The list of the select above can still fade out over it.
        await waitUntil(() => page.shadowRoot!.elementFromPoint(...centre()) === target, `the ${key} can be pressed`);
        await sendMouse({ type: 'click', position: centre() });
        await waitUntil(() => inner(), `${key} opens inside the popup`);
        await settle();
        expect(expanded(), `the popup stays open under the ${key}`).to.equal('true');
        await sendKeys({ press: 'Escape' });
        await waitUntil(() => !inner(), `Escape closes the ${key} first`);
        await settle();
        expect(expanded()).to.equal('true');
      };
      const popover = wrapped.querySelector<LyraPopover>('lr-popover')!;
      let inner = (): boolean => select.open;
      await press(select, 'select');
      inner = () => popover.open;
      await press(popover.querySelector('[slot="trigger"]')!, 'popover');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => expanded() === 'false', 'the next Escape closes the popup');

      await resize(el, 1400);
      expect(slots()).to.deep.equal(['toolbar', 'toolbar', 'toolbar', 'toolbar']);
      expect(pill.getBoundingClientRect().width).to.be.closeTo(full.width, 1);
    });
  }

  it('keeps a mark that the page set itself', async () => {
    const el = await composer(1000);
    controls(el)[0]!.setAttribute('data-compact', '');
    await resize(el, 320);
    await resize(el, 1000);
    expect(compact(el)).to.equal(1);
  });

  it('shows the button in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await composer(140);
      expect(folded(el)).to.be.greaterThan(0);
      const css = getComputedStyle(more(el));
      expect(css.color).to.not.equal(getComputedStyle(part(el, 'base')).backgroundColor);
      expect(more(el).getBoundingClientRect().width).to.be.at.least(24);
    } finally {
      await setForcedColors('none');
    }
  });

  it('changes the button without a transition under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await composer(140);
      const times = getComputedStyle(more(el)).transitionDuration.split(', ').map(time => Number.parseFloat(time));
      expect(Math.max(...times)).to.be.lessThan(0.01);
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe('data-compact', () => {
  for (const tag of ['lr-button', 'lr-toggle']) {
    it(`hides the label of ${tag} only beside an icon`, async () => {
      const shown = async (start: Element | string | null, compact = true): Promise<boolean> => {
        const el = await fixture<LyraElement>(`<${tag}${compact ? ' data-compact' : ''}>Label</${tag}>`);
        if (start !== null) {
          const adornment = typeof start === 'string' ? Object.assign(document.createElement('span'), { textContent: start }) : start;
          adornment.slot = 'start';
          el.prepend(adornment);
        }
        await settle();
        await expect(el).to.be.accessible();
        return el.shadowRoot!.querySelector('[part="label"]')!.getBoundingClientRect().width > 1;
      };
      const graphic = (): Element => document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      expect(await shown(graphic()), 'an icon stands for the control').to.equal(false);
      expect(await shown(graphic(), false), 'without the attribute').to.equal(true);
      expect(await shown(null), 'without an icon').to.equal(true);
      expect(await shown('New'), 'beside a text').to.equal(true);
      expect(await shown(''), 'beside an empty element').to.equal(true);
    });
  }
});

describe('lr-chat-composer chips-placement', () => {
  for (const layout of ['inline', 'stacked', 'below']) {
    it(`keeps chips beside the draft while all fit and above it otherwise (${layout})`, async () => {
      const el = await fixture<LyraChatComposer>(html`<lr-chat-composer
        actions-layout=${layout} chips-placement="inline" value="A draft" style="display: block; inline-size: 700px"
      >${[0, 1].map(() => html`<button slot="chips" style="inline-size: 100px">File</button>`)}</lr-chat-composer>`);
      const textarea = part(el, 'textarea');
      const beside = (): boolean => [...el.children].every(chip =>
        chip.getBoundingClientRect().right <= textarea.getBoundingClientRect().left + 1);
      const above = (): boolean => [...el.children].every(chip =>
        chip.getBoundingClientRect().bottom <= textarea.getBoundingClientRect().top + 1);
      await settle();
      expect([beside(), above()]).to.deep.equal([true, false]);
      await resize(el, 330);
      expect([beside(), above()]).to.deep.equal([false, true]);
      expect(textarea.getBoundingClientRect().right).to.be.at.most(el.getBoundingClientRect().right);
      await expect(el).to.be.accessible();
      await resize(el, 700);
      expect([beside(), above()]).to.deep.equal([true, false]);
      el.chipsPlacement = 'above';
      await settle();
      expect([beside(), above()]).to.deep.equal([false, true]);
      expect(part(el, 'textarea') === textarea, 'the same draft').to.equal(true);
    });
  }
});

describe('lr-chat-composer chips-placement changes', () => {
  it('lets go of the tray and the field it leaves', async () => {
    const { observe, unobserve } = ResizeObserver.prototype;
    const watching = new Map<ResizeObserver, Set<Element>>();
    const watched = (target: Element): boolean => [...watching.values()].some(targets => targets.has(target));
    ResizeObserver.prototype.observe = function (target, options) {
      watching.set(this, (watching.get(this) ?? new Set()).add(target));
      observe.call(this, target, options);
    };
    ResizeObserver.prototype.unobserve = function (target) {
      watching.get(this)?.delete(target);
      unobserve.call(this, target);
    };
    try {
      const el = await fixture<LyraChatComposer>(html`<lr-chat-composer
        actions-layout="below" chips-placement="inline" style="display: block; inline-size: 330px"
      >${[0, 1].map(() => html`<button slot="chips" style="inline-size: 100px">File</button>`)}</lr-chat-composer>`);
      await settle();
      const [tray, field, row] = [part(el, 'chips'), el.shadowRoot!.querySelector('.field')!, part(el, 'row')];
      expect([watched(tray), watched(field), row.hasAttribute('data-chips-above')]).to.deep.equal([true, true, true]);
      el.chipsPlacement = 'above';
      await settle();
      expect([watched(tray), watched(field), row.hasAttribute('data-chips-above')]).to.deep.equal([false, false, false]);
      expect(watched(part(el, 'chips')), 'the new tray').to.equal(true);
    } finally {
      Object.assign(ResizeObserver.prototype, { observe, unobserve });
    }
  });
});

describe('lr-chat-composer draft spacing', () => {
  it('measures its rows with the line height and padding tokens', async () => {
    const el = await fixture<LyraChatComposer>(html`<lr-chat-composer .value=${'one\ntwo\nthree'}></lr-chat-composer>`);
    const textarea = part(el, 'textarea');
    const unset = getComputedStyle(textarea);
    const native = await fixture<HTMLTextAreaElement>(html`<textarea></textarea>`);
    expect(unset.paddingInlineStart, 'the browser default').to.equal(getComputedStyle(native).paddingInlineStart);
    const tuned = await fixture<LyraChatComposer>(html`<lr-chat-composer .value=${'one\ntwo\nthree'}
      style="--lr-chat-composer-textarea-line-height: 40px; --lr-chat-composer-textarea-padding-inline: 12px 20px;
        --lr-chat-composer-textarea-padding-block: 0"></lr-chat-composer>`);
    const css = getComputedStyle(part(tuned, 'textarea'));
    expect([css.paddingInlineStart, css.paddingInlineEnd, css.lineHeight]).to.deep.equal(['12px', '20px', '40px']);
    expect(part(tuned, 'textarea').getBoundingClientRect().height).to.be.closeTo(120, 2);
  });
});
