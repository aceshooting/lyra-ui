import { expect, waitUntil } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-prompt-input.js';
import { __setHostDescriptionLoaderForTesting } from './host-description.js';

const reflects = Reflect.has(Element.prototype, 'ariaDescribedByElements');
const actions: Record<string, [act: (field: HTMLElement) => void, expected: string[]]> = {
  'a change': [(field) => { field.setAttribute('aria-describedby', 'b'); }, ['b']],
  'a removal': [(field) => { field.removeAttribute('aria-describedby'); }, []],
  'a removal and a new value': [(field) => { field.removeAttribute('aria-describedby'); field.setAttribute('aria-describedby', 'b'); }, ['b']],
  'a removal and the same value': [(field) => { field.removeAttribute('aria-describedby'); field.setAttribute('aria-describedby', 'a'); }, ['a']],
};

/** A rendered field with a hint of its own, and a bridge that loads when the test says so. */
async function setup(arrives: boolean) {
  const pending: Array<() => void> = [];
  __setHostDescriptionLoaderForTesting(() => new Promise((resolve, reject) => {
    pending.push(() => { if (arrives) resolve(import('./aria-controls.js')); else reject(new Error('chunk unavailable')); });
  }));
  const root = document.createElement('div');
  root.innerHTML = '<p id="a">First</p><p id="b">Second</p><lr-input label="Street" hint="With the number"></lr-input>';
  document.body.append(root);
  const field = root.querySelector('lr-input')!;
  await field.updateComplete;
  const control = field.shadowRoot!.querySelector('input')!;
  const described = (): string[] => Array.from(control.ariaDescribedByElements ?? [], (el) => el.id);
  const own = described();
  expect(own, 'the own hint').to.have.length(1);
  return {
    root, field, control, described, own, pending,
    settle: (): void => { for (const run of pending.splice(0)) run(); },
    // An update of the removed field can still ask for the code, which must not arrive in the next test.
    done: (): void => { root.remove(); __setHostDescriptionLoaderForTesting(() => new Promise(() => {})); },
  };
}

(reflects ? describe : describe.skip)('the description of a rendered field follows its host', () => {
  after(() => { __setHostDescriptionLoaderForTesting(undefined); });

  for (const arrives of [true, false]) for (const when of ['before', 'while', 'after']) for (const place of ['connected', 'detached']) {
    for (const [name, [act, expected]] of Object.entries(actions)) {
      it(`after ${name} ${when} the code ${arrives ? 'loads' : 'fails to load'}, ${place}`, async () => {
        const { root, field, control, described, own, pending, settle, done } = await setup(arrives);
        try {
          field.setAttribute('aria-describedby', 'a');
          expect(described(), 'in the same task').to.deep.equal(['a', ...own]);
          if (when !== 'before') await waitUntil(() => pending.length > 0, 'the code is requested');
          if (when === 'after') {
            settle();
            await field.updateComplete;
            expect(described()).to.deep.equal(['a', ...own]);
          }
          if (place === 'detached') field.remove();
          act(field);
          if (place === 'detached') root.append(field);
          else if (!(arrives && when === 'after')) {
            control.focus();
            expect(described(), 'at the first focus').to.deep.equal([...expected, ...own]);
          }
          for (let turn = 0; turn < 3; turn += 1) {
            settle();
            await new Promise((resolve) => { setTimeout(resolve); });
          }
          await field.updateComplete;
          await waitUntil(() => described().join() === [...expected, ...own].join(), `the description, now ${described().join()}`);
          field.removeAttribute('aria-describedby');
          settle();
          await field.updateComplete;
          await waitUntil(() => described().join() === own.join(), 'the own hint alone');
        } finally { done(); }
      });
    }
  }

  for (const arrives of [true, false]) for (const place of ['connected', 'detached']) {
    it(`follows a list of elements set on the host, ${place}, when the code ${arrives ? 'loads' : 'fails to load'}`, async () => {
      const { root, field, described, own, settle, done } = await setup(arrives);
      const [first, second] = root.querySelectorAll('p');
      const change = (elements: Element[] | null): void => {
        if (place === 'detached') field.remove();
        field.ariaDescribedByElements = elements;
        if (place === 'detached') root.append(field);
      };
      try {
        field.ariaDescribedByElements = [first!];
        // Firefox reports the attribute before the new list can be read; the update follows in a microtask.
        await new Promise((resolve) => { setTimeout(resolve); });
        expect(described(), 'before the next task').to.deep.equal(['a', ...own]);
        change([second!, first!]);
        await new Promise((resolve) => { setTimeout(resolve); });
        if (place === 'connected') expect(described(), 'a newer list').to.deep.equal(['b', 'a', ...own]);
        await waitUntil(() => { settle(); return described().join() === ['b', 'a', ...own].join(); }, 'the newer list');
        change(null);
        await waitUntil(() => { settle(); return described().join() === own.join(); }, 'the own hint alone');
        await field.updateComplete;
        expect(described(), 'after the load has settled').to.deep.equal(own);
      } finally { done(); }
    });
  }

  for (const arrives of [true, false]) it(`reads an id that moved to another element at the next focus, before the code ${arrives ? 'loads' : 'fails to load'} and after`, async () => {
    const { root, field, control, own, settle, done } = await setup(arrives);
    const texts = (): (string | null)[] => Array.from(control.ariaDescribedByElements ?? [], (el) => el.textContent);
    const [first, second] = root.querySelectorAll('p');
    const atFocus: (string | null)[][] = [];
    control.addEventListener('focus', () => { atFocus.push(texts()); });
    const swap = (from: Element, to: Element): void => { from.id = 'old'; to.id = 'a'; };
    try {
      field.setAttribute('aria-describedby', 'a');
      const hint = texts()[1];
      swap(first!, second!);
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      control.focus();
      control.blur();
      settle();
      await field.updateComplete;
      swap(second!, first!);
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      control.focus();
      expect(atFocus).to.deep.equal([['Second', hint], ['First', hint]]);
      control.blur();
      first!.removeAttribute('id');
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
      control.focus();
      expect(atFocus[2], 'no element has the id').to.deep.equal([hint]);
      expect(own).to.have.length(1);
    } finally { done(); }
  });

  for (const arrives of [true, false]) for (const tag of ['lr-input', 'lr-prompt-input'] as const) {
    it(`forgets a description that ${tag} had only while it was detached, when the code ${arrives ? 'loads' : 'fails to load'}`, async () => {
      const { root, settle, done } = await setup(arrives);
      const turn = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });
      try {
        const field = document.createElement(tag);
        root.append(field);
        await field.updateComplete;
        const control = tag === 'lr-input' ? field.shadowRoot!.querySelector('input')!
          : field.shadowRoot!.querySelector('lr-chat-composer')!.shadowRoot!.querySelector('textarea')!;
        root.remove();
        field.setAttribute('aria-describedby', 'b');
        field.requestUpdate();
        await turn();
        field.removeAttribute('aria-describedby');
        document.body.append(root);
        for (let round = 0; round < 3; round += 1) { settle(); await turn(); }
        expect(Array.from(control.ariaDescribedByElements ?? [], (el) => el.id), 'before any focus').to.deep.equal([]);
      } finally { done(); }
    });
  }

  it('keeps a newer list of the control itself, also after a move', async () => {
    const { root, field, control, own, settle, done } = await setup(false);
    try {
      field.setAttribute('aria-describedby', 'a');
      const local = document.createElement('span');
      field.shadowRoot!.append(local);
      control.ariaDescribedByElements = [local];
      field.remove();
      field.removeAttribute('aria-describedby');
      root.append(field);
      settle();
      await field.updateComplete;
      expect(own.length).to.equal(1);
      expect(control.ariaDescribedByElements?.length).to.equal(1);
      expect(control.ariaDescribedByElements?.[0] === local).to.equal(true);
    } finally { done(); }
  });

  it('gives the own hint back when the describing element was removed first', async () => {
    const { root, field, described, own, settle, done } = await setup(false);
    try {
      field.setAttribute('aria-describedby', 'a');
      root.querySelector('#a')!.remove();
      field.removeAttribute('aria-describedby');
      settle();
      await field.updateComplete;
      expect(described()).to.deep.equal(own);
    } finally { done(); }
  });
});
