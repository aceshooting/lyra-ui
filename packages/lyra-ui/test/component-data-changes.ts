import { expect, fixture, html } from '@open-wc/testing';
import { COMPONENTS, createSample, settled, type SampleComponent } from './component-samples.js';

const CONTROLS = 'button,a[href],input,textarea,[tabindex],[role]';

/** The controls a user can reach in the component, its slotted content and the components it renders. */
function controls(root: ParentNode, found: HTMLElement[] = []): HTMLElement[] {
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.matches(CONTROLS)) found.push(el);
    if (el.shadowRoot) controls(el.shadowRoot, found);
  }
  return found;
}

/** Keeps the first `keep` rows of every list and the first `keep` children. */
function shrink(el: SampleComponent, tag: string, keep: number): void {
  for (const [name, value] of Object.entries(COMPONENTS[tag]!.props ?? {})) {
    if (Array.isArray(value)) Object.assign(el, { [name]: value.slice(0, keep) });
  }
  for (const child of [...el.children].slice(keep)) child.remove();
}

const pointer = (type: string, x: number): PointerEvent => new PointerEvent(type, {
  bubbles: true, composed: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: x,
});

/** What the application does in the task of the interaction, before the control is used. */
const CHANGES = {
  emptied: (el, tag) => shrink(el, tag, 0),
  shortened: (el, tag) => shrink(el, tag, 1),
  disabled: el => {
    for (const part of [el, ...el.children]) if ('disabled' in part) part.disabled = true;
  },
} satisfies Record<string, (el: SampleComponent, tag: string) => void>;

const pressKey = (key: string) => (control: HTMLElement): void => {
  control.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

const USE_GROUPS: readonly (readonly [string, readonly ((control: HTMLElement) => void)[]])[] = [
  ['arrow keys', ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].map(pressKey)],
  ['navigation keys', ['Home', 'End', 'PageDown'].map(pressKey)],
  ['action keys', ['Enter', ' ', 'Delete', 'Escape', 'b'].map(pressKey)],
  ['clicks and drags', [
    control => { control.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true })); },
    control => { control.dispatchEvent(pointer('pointermove', 40)); control.dispatchEvent(pointer('pointerup', 40)); },
    control => { control.dispatchEvent(pointer('pointermove', 9)); control.dispatchEvent(pointer('pointercancel', 9)); },
  ]],
];

/** Uses every control of each sample component in the task in which the application changes that component. */
export const describeControlsDuring = (change: keyof typeof CHANGES): Mocha.Suite => describe(`controls used in the task in which their component is ${change}`, () => {
  let errors: string[];
  const onError = (event: ErrorEvent): void => { event.preventDefault(); errors.push(event.message); };
  const stayOnPage = (event: Event): void => event.preventDefault();
  beforeEach(() => {
    errors = [];
    window.addEventListener('error', onError);
    window.addEventListener('click', stayOnPage);
  });
  afterEach(() => {
    window.removeEventListener('error', onError);
    window.removeEventListener('click', stayOnPage);
  });

  const dir = change === 'shortened' ? 'rtl' : 'ltr';
  for (const [tag, { attrs = '', body, props }] of Object.entries(COMPONENTS)) {
    // Components without lists or children have no data to take away.
    if (change !== 'disabled' && !props && !body) continue;
    // Its style choices need the theme style sheet, which these pages do not load.
    if (tag === 'lr-style-panel') continue;
    // Samples share their waits; an open overlay covers the others, so those take turns.
    const opened = /\bopen\b/.test(attrs);
    describe(tag, () => {
      let expected = 0;
      before(async () => {
        const host = document.createElement('div');
        host.style.inlineSize = '600px';
        host.dir = dir;
        document.body.append(host);
        try {
          const usual = createSample(tag);
          host.append(usual);
          expected = await settled(usual);
        } finally {
          host.remove();
        }
      });

      for (const [groupName, uses] of USE_GROUPS) {
        it(`${tag} takes ${groupName} while it is ${change}, then shows new data`, async () => {
          const box = await fixture<HTMLElement>(html`<div style="inline-size:600px" dir=${dir}></div>`);
          for (const batch of opened ? uses.map(use => [use]) : [uses]) {
            const samples = batch.map(() => createSample(tag));
            box.replaceChildren(...samples);
            await Promise.all(samples.map(settled));
            samples.forEach((el, index) => {
              const targets = controls(el.shadowRoot!, controls(el)).slice(0, 40);
              for (const control of targets) control.dispatchEvent(pointer('pointerdown', 10));
              targets.at(-1)?.focus();
              CHANGES[change](el, tag);
              for (const control of targets) batch[index]!(control);
            });
            await Promise.all(samples.map(settled));
            expect(errors).to.deep.equal([]);
            for (const el of samples) {
              // A key or click may have closed what the sample had opened.
              if ('disabled' in el) el.disabled = false;
              Object.assign(el, props, opened ? { open: true } : {});
            }
            const shown = await Promise.all(samples.map(settled));
            expect(shown.map(count => count > 0)).to.deep.equal(samples.map(() => expected > 0));
          }
        });
      }
    });
  }
});
