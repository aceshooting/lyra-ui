import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraElementPickDetail, LyraElementPicker } from './element-picker.class.js';
import { describePickedElement } from './element-picker-label.js';
import { pickableChildren } from './element-picker-tree.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-element-picker.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

interface Stage {
  root: HTMLElement;
  picker: LyraElementPicker;
}

async function stage(attributes = ''): Promise<Stage> {
  const root = await fixture<HTMLElement>(html`
    <div id="stage" style="padding: 16px; inline-size: 360px">
      <section id="section">
        <button id="first" type="button" style="display:block;inline-size:120px;block-size:32px">First action</button>
        <p id="para" style="margin:0;block-size:32px">Paragraph text</p>
        <button id="last" type="button" style="display:block;inline-size:120px;block-size:32px">Last action</button>
      </section>
      <lr-element-picker></lr-element-picker>
    </div>
  `);
  const picker = root.querySelector<LyraElementPicker>('lr-element-picker')!;
  if (attributes) picker.setAttribute('exclude', attributes);
  await picker.updateComplete;
  return { root, picker };
}

async function activate(picker: LyraElementPicker): Promise<void> {
  picker.active = true;
  await picker.updateComplete;
}

async function moveTo(element: Element): Promise<void> {
  const [x, y] = center(element);
  await sendMouse({ type: 'move', position: [x, y] });
}

function outline(picker: LyraElementPicker): HTMLElement | null {
  return picker.shadowRoot!.querySelector<HTMLElement>('[part="outline"]');
}

function tooltipText(picker: LyraElementPicker): string {
  return picker.shadowRoot!.querySelector('[part="tooltip"]')?.textContent?.trim() ?? '';
}

function liveText(): string {
  return [...document.querySelectorAll('[data-lr-live-region="polite"]')].map((region) => region.textContent ?? '').join(' ');
}

function highlightedId(picker: LyraElementPicker): string {
  return picker.highlightedElement?.id ?? '';
}

describe('<lr-element-picker>', () => {
  afterEach(async () => {
    await resetMouse();
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`keeps a readable tooltip at the viewport inline end in ${dir}`, async () => {
      const root = await fixture<HTMLElement>(html`
        <div dir=${dir}>
          <button type="button" aria-label="Identify this edge target"
            style="position:fixed;inset-block-start:32px;inset-inline-end:2px;inline-size:24px;block-size:24px">
          </button>
          <lr-element-picker active></lr-element-picker>
        </div>
      `);
      const picker = root.querySelector('lr-element-picker')!;
      const target = root.querySelector('button')!;
      await moveTo(target);
      await waitUntil(() => picker.shadowRoot!.querySelector('[part="tooltip"]') !== null);
      const tooltip = picker.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
      const box = tooltip.getBoundingClientRect();
      expect(box.width).to.be.greaterThan(100);
      expect(box.left).to.be.at.least(-1);
      expect(box.right).to.be.at.most(document.documentElement.clientWidth + 1);
    });
  }

  it('renders nothing visible and binds nothing while inactive', async () => {
    const { picker, root } = await stage();
    expect(picker.active).to.equal(false);
    expect(outline(picker) === null).to.equal(true);
    await moveTo(root.querySelector('#para')!);
    await settlePointer();
    expect(highlightedId(picker)).to.equal('');
  });

  it('follows the deepest element under the pointer with a non-interactive outline and tooltip, and is accessible', async () => {
    const root = await fixture<HTMLElement>(html`
      <div style="padding: 16px">
        <p id="para" style="margin:0;block-size:32px">Paragraph text</p>
        <lr-element-picker active></lr-element-picker>
      </div>
    `);
    const picker = root.querySelector<LyraElementPicker>('lr-element-picker')!;
    expect(picker.active).to.equal(true);
    const para = root.querySelector<HTMLElement>('#para')!;
    const hover = oneEvent(picker, 'lr-element-hover');
    await moveTo(para);
    const event = (await hover) as CustomEvent<LyraElementPickDetail>;
    expect(event.detail.element.id).to.equal('para');
    expect(event.detail.label).to.equal('p "Paragraph text"');
    await picker.updateComplete;

    const box = outline(picker)!;
    expect(box === null).to.equal(false);
    expect(getComputedStyle(box).pointerEvents).to.equal('none');
    expect(getComputedStyle(box).position).to.equal('fixed');
    const target = para.getBoundingClientRect();
    const drawn = box.getBoundingClientRect();
    expect(Math.abs(drawn.left - target.left)).to.be.below(1.5);
    expect(Math.abs(drawn.top - target.top)).to.be.below(1.5);
    expect(Math.abs(drawn.width - target.width)).to.be.below(1.5);
    expect(tooltipText(picker)).to.equal('p "Paragraph text"');
    // The picker's own UI is transparent to hit testing: the same point still reports the paragraph.
    await moveTo(para);
    await settlePointer();
    expect(highlightedId(picker)).to.equal('para');
    await expect(picker).to.be.accessible();
  });

  it('picks with a click, swallows the page click, and ends picking', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const button = root.querySelector<HTMLButtonElement>('#first')!;
    let pageClicks = 0;
    button.addEventListener('click', () => { pageClicks += 1; });
    const picked = oneEvent(picker, 'lr-element-pick');
    const [x, y] = center(button);
    await sendMouse({ type: 'click', position: [x, y] });
    const event = (await picked) as CustomEvent<LyraElementPickDetail>;
    expect(event.detail.element.id).to.equal('first');
    expect(event.detail.label).to.equal('button "First action"');
    expect(event.detail.rect.width).to.be.closeTo(120, 1);
    expect(pageClicks).to.equal(0);
    expect(picker.active).to.equal(false);
    expect(picker.hasAttribute('active')).to.equal(false);
    await picker.updateComplete;
    expect(outline(picker) === null).to.equal(true);
  });

  it('picks nothing after pointercancel and clears the highlight', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const para = root.querySelector<HTMLElement>('#para')!;
    await moveTo(para);
    await waitUntil(() => highlightedId(picker) === 'para', 'hovered');
    let picks = 0;
    picker.addEventListener('lr-element-pick', () => { picks += 1; });
    const [x, y] = center(para);
    para.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, isPrimary: true, button: 0, clientX: x, clientY: y }));
    para.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true, isPrimary: true, clientX: x, clientY: y }));
    para.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y }));
    await picker.updateComplete;
    expect(picks).to.equal(0);
    expect(highlightedId(picker)).to.equal('');
    expect(picker.active).to.equal(true);
  });

  it('leaves secondary-button and non-primary presses to the page without arming a pick', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const para = root.querySelector<HTMLElement>('#para')!;
    let picks = 0;
    picker.addEventListener('lr-element-pick', () => { picks += 1; });
    const [x, y] = center(para);
    for (const init of [{ isPrimary: true, button: 2 }, { isPrimary: false, button: 0 }]) {
      const press = new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, ...init });
      para.dispatchEvent(press);
      expect(press.defaultPrevented, JSON.stringify(init)).to.equal(false);
      const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y });
      para.dispatchEvent(click);
      expect(click.defaultPrevented, JSON.stringify(init)).to.equal(false);
    }
    await picker.updateComplete;
    expect(picks).to.equal(0);
    expect(picker.active).to.equal(true);
  });

  it('picks the pressed highlight when the release lands outside every element', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const para = root.querySelector<HTMLElement>('#para')!;
    const [x, y] = center(para);
    para.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, isPrimary: true, button: 0, clientX: x, clientY: y }));
    expect(highlightedId(picker)).to.equal('para');
    const picked = oneEvent(picker, 'lr-element-pick');
    para.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: -50, clientY: -50 }));
    const event = (await picked) as CustomEvent<LyraElementPickDetail>;
    expect(event.detail.element.id).to.equal('para');
    expect(picker.active).to.equal(false);
  });

  it('ignores viewport scroll and resize while nothing is highlighted', async () => {
    const { picker } = await stage();
    await activate(picker);
    let hovers = 0;
    picker.addEventListener('lr-element-hover', () => { hovers += 1; });
    window.dispatchEvent(new Event('resize'));
    document.dispatchEvent(new Event('scroll'));
    await picker.updateComplete;
    expect(hovers).to.equal(0);
    expect(highlightedId(picker)).to.equal('');
    expect(outline(picker) === null).to.equal(true);
  });

  it('cancels with Escape through the overlay stack', async () => {
    const { picker } = await stage();
    await activate(picker);
    const cancelled = oneEvent(picker, 'lr-element-pick-cancel');
    await sendKeys({ press: 'Escape' });
    const event = await cancelled;
    expect(event.detail).to.equal(null);
    expect(picker.active).to.equal(false);
  });

  it('moves through the composed tree with arrow keys and picks with Enter', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => highlightedId(picker) === 'para', 'hovered');

    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('last');
    await sendKeys({ press: 'ArrowLeft' });
    expect(highlightedId(picker)).to.equal('para');
    await sendKeys({ press: 'ArrowUp' });
    expect(highlightedId(picker)).to.equal('section');
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('first');
    await waitUntil(() => liveText().includes('button "First action"'), 'keyboard move announced');

    const picked = oneEvent(picker, 'lr-element-pick');
    await sendKeys({ press: 'Enter' });
    const event = (await picked) as CustomEvent<LyraElementPickDetail>;
    expect(event.detail.element.id).to.equal('first');
    await waitUntil(() => liveText().includes('Picked button "First action"'), 'pick announced');
  });

  it('swaps ArrowLeft and ArrowRight under RTL', async () => {
    const { picker, root } = await stage();
    root.setAttribute('dir', 'rtl');
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => highlightedId(picker) === 'para', 'hovered');
    await sendKeys({ press: 'ArrowLeft' });
    expect(highlightedId(picker)).to.equal('last');
    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('para');
    await picker.updateComplete;
    // The outline is placed with logical insets and still covers the element.
    const drawn = outline(picker)!.getBoundingClientRect();
    const target = root.querySelector('#para')!.getBoundingClientRect();
    expect(Math.abs(drawn.right - target.right)).to.be.below(1.5);
  });

  it('starts keyboard navigation at the focused element', async () => {
    const { picker, root } = await stage();
    const last = root.querySelector<HTMLButtonElement>('#last')!;
    last.focus();
    await activate(picker);
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('last');
  });

  it('descends into open shadow roots and reports slotted content where it renders', async () => {
    const { picker, root } = await stage();
    const host = document.createElement('div');
    host.id = 'card';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<header id="card-head" style="block-size:30px">Card heading</header><div id="card-body"><slot></slot></div>';
    const slotted = document.createElement('p');
    slotted.id = 'slotted';
    slotted.style.cssText = 'margin:0;block-size:30px';
    slotted.textContent = 'Slotted body';
    host.append(slotted);
    root.prepend(host);
    await activate(picker);

    await moveTo(shadow.getElementById('card-head')!);
    await waitUntil(() => highlightedId(picker) === 'card-head', 'shadow part highlighted');
    expect(tooltipText(picker)).to.equal('header "Card heading"');

    await moveTo(slotted);
    await waitUntil(() => highlightedId(picker) === 'slotted', 'slotted content highlighted');
    await sendKeys({ press: 'ArrowUp' });
    expect(highlightedId(picker)).to.equal('card-body');
    await sendKeys({ press: 'ArrowUp' });
    expect(highlightedId(picker)).to.equal('card');
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('card-head');
  });

  it('navigates through boxed assigned and fallback slot content in rendered order', async () => {
    const { picker, root } = await stage();
    const host = document.createElement('section');
    host.id = 'card';
    host.attachShadow({ mode: 'open' }).innerHTML = `
      <div style="display: contents">
        <slot name="assigned"></slot>
        <slot name="empty"><button id="fallback">Fallback action</button></slot>
      </div>
      <button style="display: none">Hidden action</button>
      <button id="last-in-card">Last action</button>
    `;
    const assigned = document.createElement('button');
    assigned.slot = 'assigned';
    assigned.id = 'assigned';
    assigned.textContent = 'Assigned action';
    host.append(assigned);
    root.prepend(host);
    await activate(picker);
    await moveTo(assigned);
    await waitUntil(() => highlightedId(picker) === 'assigned');

    await sendKeys({ press: 'ArrowUp' });
    expect(highlightedId(picker)).to.equal('card');
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('assigned');
    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('fallback');
    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('last-in-card');
    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('last-in-card');
  });

  it('flips the tooltip above a bottom-edge target, redraws it after a viewport event and clears it on removal', async () => {
    const { picker, root } = await stage();
    const target = root.querySelector<HTMLButtonElement>('#last')!;
    target.style.position = 'fixed';
    target.style.insetBlockEnd = '2px';
    await activate(picker);
    await moveTo(target);
    await waitUntil(() => highlightedId(picker) === 'last');
    await picker.updateComplete;

    const tooltip = () => picker.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]');
    expect(tooltip()?.dataset['placement']).to.equal('above');
    expect(tooltip()!.getBoundingClientRect().bottom).to.be.at.most(target.getBoundingClientRect().top + 1);

    target.style.insetBlockEnd = '160px';
    window.dispatchEvent(new Event('resize'));
    await picker.updateComplete;
    expect(tooltip()?.dataset['placement']).to.equal('below');
    await waitUntil(
      () => Math.abs(outline(picker)!.getBoundingClientRect().top - target.getBoundingClientRect().top) < 1,
      'outline reaches the moved target after its transition',
      { timeout: 5000 },
    );

    target.remove();
    window.dispatchEvent(new Event('scroll'));
    await picker.updateComplete;
    expect(highlightedId(picker)).to.equal('');
    expect(Boolean(outline(picker))).to.equal(false);
  });

  it('keeps picking when Enter is pressed after the highlighted element is removed', async () => {
    const { picker, root } = await stage();
    const target = root.querySelector('#last')!;
    await activate(picker);
    await moveTo(target);
    await waitUntil(() => highlightedId(picker) === 'last');

    let picks = 0;
    picker.addEventListener('lr-element-pick', () => { picks += 1; });
    target.remove();
    await sendKeys({ press: 'Enter' });
    expect(picks).to.equal(0);
    expect(picker.active).to.equal(true);
    expect(highlightedId(picker)).to.equal('');

    const next = root.querySelector('#first')!;
    const picked = oneEvent(picker, 'lr-element-pick');
    await sendMouse({ type: 'click', position: center(next) });
    expect((await picked).detail.element.id).to.equal('first');
  });

  it('ignores elements matching exclude, with their composed subtrees', async () => {
    const { picker, root } = await stage('#section');
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => highlightedId(picker) !== '', 'something highlighted');
    expect(highlightedId(picker)).to.equal('stage');
  });

  it('never puts a form-control value into the label', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <label id="lbl">Email <input id="email" value="secret@example.com" /></label>
        <textarea id="notes" aria-label="Notes">private notes</textarea>
        <select id="pick" title="Fruit"><option selected>Mango</option></select>
        <div id="editable" contenteditable="true">draft text</div>
      </div>
    `);
    expect(describePickedElement(root.querySelector('#email')!)).to.equal('input "Email"');
    expect(describePickedElement(root.querySelector('#lbl')!)).to.equal('label "Email"');
    expect(describePickedElement(root.querySelector('#notes')!)).to.equal('textarea "Notes"');
    expect(describePickedElement(root.querySelector('#pick')!)).to.equal('select "Fruit"');
    expect(describePickedElement(root.querySelector('#editable')!)).to.equal('div');
    expect(describePickedElement(root)).to.not.include('Mango');
    expect(describePickedElement(root)).to.not.include('private');
  });

  it('names editable descendants from hidden labels without exposing the edited text', async () => {
    const { picker, root } = await stage();
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.innerHTML = '<span id="part-of-draft" aria-labelledby="unknown part-of-draft editor-label">Draft text</span>';
    root.prepend(editor);
    const label = document.createElement('span');
    label.id = 'editor-label';
    label.hidden = true;
    label.textContent = 'Article title';
    root.prepend(label);
    const target = editor.querySelector('span')!;
    await activate(picker);
    await moveTo(target);
    await waitUntil(() => highlightedId(picker) === 'part-of-draft');
    expect(tooltipText(picker)).to.equal('span "Article title"');
    const picked = oneEvent<CustomEvent<LyraElementPickDetail>>(picker, 'lr-element-pick');
    await sendKeys({ press: 'Enter' });
    expect((await picked).detail.label).to.equal('span "Article title"');
  });

  it('starts on the nearest included ancestor and leaves modified keys with the page', async () => {
    const { picker, root } = await stage('#first');
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('#first')!);
    await activate(picker);

    await sendKeys({ press: 'Enter' });
    expect(picker.active).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('section');
    await sendKeys({ press: 'Control+ArrowDown' });
    expect(highlightedId(picker)).to.equal('section');
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker)).to.equal('para');

    // A selector being edited by the caller may briefly fail to parse.
    picker.exclude = '[';
    await sendKeys({ press: 'ArrowLeft' });
    expect(highlightedId(picker)).to.equal('first');
    await sendKeys({ press: 'Escape' });
    expect(picker.active).to.equal(false);
  });

  it('announces activation in English by default and honours a .strings override', async () => {
    const { picker } = await stage();
    await activate(picker);
    await waitUntil(() => liveText().includes('Element picker on.'), 'English activation announcement');
    picker.active = false;
    await picker.updateComplete;

    picker.strings = { elementPickerCancelled: 'Choix annulé' };
    await activate(picker);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => liveText().includes('Choix annulé'), 'override reached the live region');
  });

  it('resets transient state on disconnect and resumes picking on reconnect', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => highlightedId(picker) === 'para', 'hovered');
    picker.remove();
    expect(highlightedId(picker)).to.equal('');
    root.append(picker);
    await picker.updateComplete;
    expect(picker.active).to.equal(true);
    await moveTo(root.querySelector('#first')!);
    await waitUntil(() => highlightedId(picker) === 'first', 'picking resumed after reconnect');
    const cancelled = oneEvent(picker, 'lr-element-pick-cancel');
    await sendKeys({ press: 'Escape' });
    await cancelled;
  });

  it('animates the outline with the motion token and stops under reduced motion', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => outline(picker) !== null, 'outline rendered');
    const duration = (): number => Math.max(...getComputedStyle(outline(picker)!).transitionDuration.split(',').map((value) => parseFloat(value)));
    expect(duration()).to.be.above(0.01);
    try {
      await setReducedMotion('reduce');
      await waitUntil(() => duration() < 0.01, 'reduced motion stops the transition');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps picking after the exclude attribute is removed and drops a newly excluded highlight', async () => {
    const { picker, root } = await stage('#first');
    await activate(picker);
    picker.removeAttribute('exclude');
    await picker.updateComplete;
    expect(picker.exclude).to.equal('');
    await moveTo(root.querySelector('#first')!);
    await waitUntil(() => highlightedId(picker) === 'first', 'an un-excluded element highlights');
    picker.exclude = '#first';
    await picker.updateComplete;
    expect(highlightedId(picker)).to.equal('');
    expect(Boolean(outline(picker))).to.equal(false);
  });

  it('does not pick a highlighted element the page has excluded since', async () => {
    const { picker, root } = await stage('.toolbar');
    const picks: string[] = [];
    picker.addEventListener('lr-element-pick', (event) => picks.push(event.detail.element.id));
    await activate(picker);
    await moveTo(root.querySelector('#first')!);
    await waitUntil(() => highlightedId(picker) === 'first', 'highlighted');
    root.classList.add('toolbar');
    await sendKeys({ press: 'Enter' });
    expect([picks, highlightedId(picker), picker.active]).to.deep.equal([[], '', true]);
    root.classList.remove('toolbar');
    await settlePointer();
    const [x, y] = center(root.querySelector('#last')!);
    await sendMouse({ type: 'click', position: [x, y] });
    await waitUntil(() => picks.length === 1, 'the session goes on');
    expect(picks).to.deep.equal(['last']);
  });

  it('releases its top-layer promotion on disconnect and restores it on reconnect', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const layer = picker.shadowRoot!.querySelector<HTMLElement>('.layer')!;
    const promoted = layer.hasAttribute('popover');
    picker.remove();
    expect(layer.hasAttribute('popover')).to.equal(false);
    root.append(picker);
    await picker.updateComplete;
    expect(layer.hasAttribute('popover')).to.equal(promoted);
    expect(getComputedStyle(layer).display).to.not.equal('none');
  });

  it('never starts keyboard navigation on an excluded body', async () => {
    const { picker } = await stage('body');
    await activate(picker);
    await sendKeys({ press: 'ArrowDown' });
    expect(picker.highlightedElement === null).to.equal(true);
    expect(picker.active).to.equal(true);
  });

  it('never picks a highlighted element that left the document', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    const para = root.querySelector<HTMLElement>('#para')!;
    const [x, y] = center(para);
    para.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, isPrimary: true, button: 0, clientX: x, clientY: y }));
    expect(highlightedId(picker)).to.equal('para');
    let picks = 0;
    picker.addEventListener('lr-element-pick', () => { picks += 1; });
    para.remove();
    root.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: -50, clientY: -50 }));
    expect(picks).to.equal(0);
    expect(picker.active).to.equal(true);
  });

  it('leaves a keyboard click to the page after a press whose release never arrived', async () => {
    const { picker, root } = await stage();
    const button = root.querySelector<HTMLButtonElement>('#first')!;
    await focusByKeyboard(button);
    await activate(picker);
    const para = root.querySelector<HTMLElement>('#para')!;
    const [x, y] = center(para);
    para.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, isPrimary: true, button: 0, clientX: x, clientY: y }));
    let picks = 0;
    let clicks = 0;
    picker.addEventListener('lr-element-pick', () => { picks += 1; });
    button.addEventListener('click', () => { clicks += 1; });
    await sendKeys({ press: 'Space' });
    expect([picks, clicks]).to.deep.equal([0, 1]);
    expect(picker.active).to.equal(true);
  });

  it('keeps the tooltip inside the viewport for a target taller than the viewport', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="tall" style="position:fixed;inset-block-start:0;inset-inline-start:0;inline-size:200px;block-size:200vh"></div>
        <lr-element-picker active></lr-element-picker>
      </div>
    `);
    const picker = root.querySelector<LyraElementPicker>('lr-element-picker')!;
    await sendMouse({ type: 'move', position: [100, 100] });
    await waitUntil(() => highlightedId(picker) === 'tall', 'tall target highlighted');
    await picker.updateComplete;
    const tooltip = picker.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const box = tooltip.getBoundingClientRect();
    expect(box.top).to.be.at.least(0);
    expect(box.bottom).to.be.at.most(document.documentElement.clientHeight + 0.5);
  });

  it('mounts the shared polite announcement sink eagerly on connect', async () => {
    const { picker } = await stage();
    expect(picker.active).to.equal(false);
    expect(document.querySelector('[data-lr-live-region="polite"]') !== null).to.equal(true);
  });

  it('ignores IME keyCode 229 and Shift-modified keys during keyboard navigation', async () => {
    const { picker, root } = await stage();
    await activate(picker);
    await moveTo(root.querySelector('#para')!);
    await waitUntil(() => highlightedId(picker) === 'para', 'hovered');

    const imeArrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true });
    Object.defineProperty(imeArrow, 'keyCode', { value: 229 });
    document.dispatchEvent(imeArrow);
    expect(imeArrow.defaultPrevented).to.equal(false);
    expect(highlightedId(picker)).to.equal('para');

    const shiftArrow = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      shiftKey: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.dispatchEvent(shiftArrow);
    expect(shiftArrow.defaultPrevented).to.equal(false);
    expect(highlightedId(picker)).to.equal('para');

    const shiftEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      shiftKey: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.dispatchEvent(shiftEnter);
    expect(shiftEnter.defaultPrevented).to.equal(false);
    expect(picker.active).to.equal(true);
  });

  it('walks children of a non-HTML slot element without throwing', async () => {
    const { root } = await stage();
    const foreignSlot = document.createElementNS('urn:example', 'slot');
    const child = document.createElement('div');
    child.id = 'foreign-slot-child';
    child.style.cssText = 'inline-size:60px;block-size:20px';
    foreignSlot.append(child);
    root.append(foreignSlot);

    expect(pickableChildren(foreignSlot, () => false).map((node) => node.id)).to.deep.equal(['foreign-slot-child']);
  });
});

it('names an input from its hidden associated label', async () => {
  const root = await fixture(html`<div><label hidden for="field">Account name</label><input id="field" value="draft"></div>`);
  expect(describePickedElement(root.querySelector('input')!)).to.equal('input "Account name"');
});

it('forgets a press whose release went to another window', async () => {
  const { root, picker } = await stage();
  await activate(picker);
  const target = root.querySelector<HTMLElement>('#first')!;
  const picked: Element[] = [];
  picker.addEventListener('lr-element-pick', (event) => picked.push(event.detail.element));
  const [clientX, clientY] = center(target);
  const init = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 0 };
  const press = (): void => {
    target.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerId: 1, isPrimary: true }));
  };
  press();
  window.dispatchEvent(new Event('blur'));
  target.dispatchEvent(new MouseEvent('click', init));
  expect(picked.length).to.equal(0);
  press();
  target.dispatchEvent(new MouseEvent('click', init));
  expect(picked.length).to.equal(1);
  expect(picked[0] === target).to.equal(true);
});

it('keeps the highlight where the tree ends and treats an exclusion that is not text as none', async () => {
  const { root, picker } = await stage();
  (picker as unknown as { exclude: unknown }).exclude = ['#para'];
  await activate(picker);
  const picked = oneEvent(picker, 'lr-element-pick');
  await moveTo(root.querySelector('#para')!);
  await waitUntil(() => outline(picker) !== null);
  await sendKeys({ press: 'ArrowDown' });
  await sendKeys({ press: 'Enter' });
  expect((await picked as CustomEvent<LyraElementPickDetail>).detail.element.id).to.equal('para');
  await resetMouse();
});

it('reads the tag, root and children of a form through its prototype', async () => {
  const form = document.createElement('form');
  for (const name of ['children', 'localName', 'shadowRoot']) form.append(Object.assign(document.createElement('input'), { name }));
  document.body.append(form);
  try {
    expect(pickableChildren(form, () => false).length).to.equal(3);
    expect(describePickedElement(form)).to.equal('form');
  } finally {
    form.remove();
  }
});

it('describes and walks a form whose controls are named like DOM members', async () => {
  const names = ['children', 'getClientRects', 'getBoundingClientRect', 'isConnected', 'matches'];
  const root = await fixture<HTMLElement>(html`<div>
    <form id="form" title="Account">${names.map((name) => html`<input name=${name}>`)}<button id="inside" type="button">Save</button></form>
    <lr-element-picker exclude=".none"></lr-element-picker></div>`);
  const picker = root.querySelector<LyraElementPicker>('lr-element-picker')!;
  await activate(picker);
  try {
    await moveTo(root.querySelector('#inside')!);
    await waitUntil(() => highlightedId(picker) === 'inside');
    await sendKeys({ press: 'ArrowUp' });
    await picker.updateComplete;
    expect(picker.highlightedElement === root.querySelector('#form')).to.equal(true);
    expect(tooltipText(picker).startsWith('form ')).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    expect(picker.highlightedElement?.getAttribute('name')).to.equal('children');
    await sendKeys({ press: 'ArrowUp' });
    const pick = oneEvent(picker, 'lr-element-pick');
    await sendKeys({ press: 'Enter' });
    expect(((await pick).detail as LyraElementPickDetail).rect.width).to.be.greaterThan(0);
  } finally {
    await resetMouse();
  }
});

describe('<lr-element-picker> in a closed shadow root', () => {
  afterEach(() => resetMouse());

  it('picks elements of its own root, by pointer and by keyboard', async () => {
    const host = await fixture<HTMLElement>(html`<div id="shell"></div>`);
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<button id="one" type="button" style="display:block;inline-size:120px;block-size:32px">One</button>
      <button id="two" type="button" style="display:block;inline-size:120px;block-size:32px">Two</button>
      <button id="three" type="button" data-skip style="display:block;inline-size:120px;block-size:32px">Three</button>`;
    const picker = document.createElement('lr-element-picker') as LyraElementPicker;
    picker.exclude = '[data-skip]';
    root.append(picker);
    await activate(picker);
    await moveTo(root.querySelector('#one')!);
    await waitUntil(() => highlightedId(picker) === 'one', 'the element of the closed root');
    await sendKeys({ press: 'ArrowRight' });
    expect(highlightedId(picker)).to.equal('two');
    await moveTo(root.querySelector('#three')!);
    await waitUntil(() => highlightedId(picker) !== 'two');
    expect(highlightedId(picker), 'excluded').to.not.equal('three');
    picker.active = false;
    await picker.updateComplete;
    root.querySelector<HTMLElement>('#two')!.focus();
    await activate(picker);
    await sendKeys({ press: 'ArrowDown' });
    expect(highlightedId(picker), 'starts at the focus').to.equal('two');
  });

  it('takes no input after it was turned off in the same task', async () => {
    const { root, picker } = await stage();
    await activate(picker);
    const events: string[] = [];
    for (const name of ['lr-element-hover', 'lr-element-pick', 'lr-element-pick-cancel']) picker.addEventListener(name, () => events.push(name));
    picker.active = false;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    root.querySelector('#first')!.dispatchEvent(click);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true });
    root.querySelector('#first')!.dispatchEvent(escape);
    expect([events, click.defaultPrevented, escape.defaultPrevented]).to.deep.equal([[], false, false]);
  });
});
