import { expect, fixture, html } from '@open-wc/testing';
import { collectionTruncationWarningKey } from '../internal/collection-snapshot.js';
import { captureConsoleWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';
import { DATA_COMPONENTS, createDataSample as create, restoreDataSample as again, settledParts as settled, type SampleComponent } from '../../test/data-component-samples.js';

const KEYS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageDown', 'PageUp', 'Enter', ' ', 'Delete', 'Escape', 'F2', 'b'];
const CONTROLS = 'button,a[href],input,textarea,canvas,[tabindex],[role]';

/** The controls a user can reach in the component, its slotted content and the components it renders. */
function controls(root: ParentNode, found: HTMLElement[] = []): HTMLElement[] {
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.matches(CONTROLS)) found.push(el);
    if (el.shadowRoot) controls(el.shadowRoot, found);
  }
  return found;
}

/** Keeps the first `keep` rows of every list, also of lists inside an object, and the first `keep` children. */
function shrink(el: SampleComponent, tag: string, keep: number): void {
  const less = (value: unknown): unknown => Array.isArray(value) ? value.slice(0, keep)
    : value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
      ? Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, Array.isArray(entry) ? entry.slice(0, keep) : entry])) : value;
  for (const [name, value] of Object.entries(DATA_COMPONENTS[tag]!.props ?? {})) Object.assign(el, { [name]: less(value) });
  for (const child of [...el.children].slice(keep)) child.remove();
}

const pointer = (type: string, x: number): PointerEvent => new PointerEvent(type, {
  bubbles: true, composed: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: x,
});
const key = (name: string) => (control: HTMLElement): void => {
  control.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
};
const USES: ((control: HTMLElement) => void)[] = [
  ...KEYS.map(key),
  // A mark of a plot is an SVG element, which has no click().
  control => { control.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true })); },
  control => { control.dispatchEvent(pointer('pointermove', 40)); control.dispatchEvent(pointer('pointerup', 40)); },
  control => { control.dispatchEvent(pointer('pointermove', 9)); control.dispatchEvent(pointer('pointercancel', 9)); },
  control => { control.dispatchEvent(pointer('pointermove', 60)); control.dispatchEvent(pointer('lostpointercapture', 60)); },
];

/** Painting open modal panels can take seconds without a GPU. Give each group its own test. */
const MODALS = new Set(['lr-dialog', 'lr-drawer', 'lr-sheet']);
const MODALS_AT_ONCE = 6;

describe('chart, data, media and overlay controls used while the application changes their data', () => {
  let errors: string[];
  const onError = (event: ErrorEvent): void => {
    event.preventDefault();
    if (!event.message.includes('ResizeObserver loop')) errors.push(event.message);
  };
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

  const changes: [string, 'ltr' | 'rtl', (el: SampleComponent, tag: string) => void][] = [
    ['its data is emptied', 'ltr', (el, tag) => shrink(el, tag, 0)],
    ['its data is shortened', 'rtl', (el, tag) => shrink(el, tag, 1)],
    ['it is removed', 'ltr', el => el.remove()],
  ];
  for (const tag of Object.keys(DATA_COMPONENTS)) {
    const size = MODALS.has(tag) ? MODALS_AT_ONCE : USES.length;
    for (const [change, direction, apply] of changes) {
      for (let first = 0; first < USES.length; first += size) {
        const last = Math.min(first + size, USES.length);
        const group = size === USES.length ? '' : ` (interactions ${first + 1}–${last})`;
        it(`${tag} takes keys, clicks and drags in the task in which ${change}, then shows its data again${group}`, async () => {
          const box = await fixture<HTMLElement>(html`<div style="inline-size:600px" dir=${direction}></div>`);
          const usual = create(tag);
          box.append(usual);
          const expected = await settled(usual);
          // One copy per use, so that a use never meets the traces of another one.
          const copies = USES.slice(first, last).map(use => ({ use, el: create(tag) }));
          box.replaceChildren(...copies.map(({ el }) => el));
          for (const { el } of copies) await el.updateComplete;
          await settled(copies[0]!.el);
          for (const { use, el } of copies) {
            const targets = controls(el.shadowRoot!, controls(el)).slice(0, 40);
            for (const control of targets) control.dispatchEvent(pointer('pointerdown', 10));
            targets.at(-1)?.focus();
            apply(el, tag);
            for (const control of targets) use(control);
          }
          for (const { el } of copies) await el.updateComplete;
          await settled(copies[0]!.el);
          expect(errors).to.deep.equal([]);
          for (const { el } of copies) {
            again(el, tag);
            box.append(el);
          }
          for (const { el } of copies) await el.updateComplete;
          await settled(copies[0]!.el);
          expect(copies.filter(({ el }) => el.shadowRoot!.querySelectorAll('[part]').length > 0 !== expected > 0).length).to.equal(0);
        });
      }
    }
  }

  for (const tag of Object.keys(DATA_COMPONENTS)) {
    // Options such as a row key keep their value: only data comes from a file or a server.
    const props = Object.entries(DATA_COMPONENTS[tag]!.props ?? {}).filter(([, value]) => typeof value === 'object').map(([name]) => name);
    if (!props.length) continue;
    // An unreadable list loses entries, which a once-per-page warning reports.
    for (const name of props) expectDevWarning(collectionTruncationWarningKey(tag, name));
    it(`${tag} shows no data for values it cannot read and recovers with its data`, async () => {
      const box = await fixture<HTMLElement>(html`<div style="inline-size:600px"></div>`);
      const { proxy, revoke } = Proxy.revocable<unknown[]>([], {});
      revoke();
      const failing = Object.defineProperty([{}], 0, { enumerable: true, get() { throw new Error('unreadable'); } });
      const el = create(tag);
      box.append(el);
      const expected = await settled(el);
      const assign = async (): Promise<void> => {
        for (const value of [null, undefined, 'text', 7, proxy, failing, [null], [{}]]) {
          for (const name of props) {
            Object.assign(el, { [name]: value });
            await settled(el);
            expect(errors, `${name} = ${typeof value}`).to.deep.equal([]);
          }
          again(el, tag);
          expect(await settled(el) > 0).to.equal(expected > 0);
        }
      };
      if (tag !== 'lr-word-cloud') { await assign(); return; }
      // The word cloud also reports each number of words that it leaves out.
      const warnings = await captureConsoleWarnings(assign);
      expect(warnings.map(String).filter(text => !text.includes(tag))).to.deep.equal([]);
    });
  }
});
