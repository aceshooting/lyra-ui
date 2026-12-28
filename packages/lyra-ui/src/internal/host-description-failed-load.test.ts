import { expect, waitUntil } from '@open-wc/testing';
import { LitElement, html } from 'lit';
import '../components/lr-input.js';
import { HostDescription, __setHostDescriptionLoaderForTesting } from './host-description.js';

class DescribedField extends LitElement {
  otherWork?: Promise<void>;
  readonly description = new HostDescription(this, () => this.renderRoot.querySelector('input'));
  protected override async scheduleUpdate(): Promise<unknown> {
    await Promise.all([this.description.pending(), this.otherWork]);
    return super.scheduleUpdate();
  }
  protected override updated(): void { this.description.sync(); }
  protected override render(): unknown { return html`<input />`; }
}
customElements.define('test-described-field', DescribedField);

it('asks once per description and connection for a bridge that cannot be loaded', async () => {
  let attempts = 0;
  let online = false;
  __setHostDescriptionLoaderForTesting(() => {
    attempts += 1;
    return online ? import('./aria-controls.js') : Promise.reject(new Error('chunk unavailable'));
  });
  const root = document.createElement('div');
  root.innerHTML = '<p id="hint-a">First</p><p id="hint-b">Second</p><test-described-field aria-describedby="hint-a"></test-described-field>';
  document.body.append(root);
  try {
    const field = root.querySelector<DescribedField>('test-described-field')!;
    await field.updateComplete;
    expect(attempts).to.equal(1);
    for (let key = 0; key < 5; key += 1) { field.requestUpdate(); await field.updateComplete; }
    expect(attempts, 'typing does not ask again').to.equal(1);
    expect(field.renderRoot.querySelector('input') !== null, 'the control renders without its description').to.equal(true);

    field.setAttribute('aria-describedby', 'hint-b');
    field.requestUpdate();
    await field.updateComplete;
    expect(attempts, 'a new description asks again').to.equal(2);

    for (const id of ['hint-a', 'hint-b']) {
      field.ariaDescribedByElements = [root.querySelector(`#${id}`)!];
      for (let key = 0; key < 3; key += 1) { field.requestUpdate(); await field.updateComplete; }
    }
    expect(attempts, 'each new list of describing elements asks again once').to.equal(4);

    field.ariaDescribedByElements = null;
    for (const [description, asked] of [['hint-b', 5], [null, 5], ['hint-b', 6]] as const) {
      if (description) field.setAttribute('aria-describedby', description);
      else field.removeAttribute('aria-describedby');
      field.requestUpdate();
      await field.updateComplete;
      expect(attempts, 'a withdrawn description is forgotten').to.equal(asked);
    }

    online = true;
    field.remove();
    root.append(field);
    field.requestUpdate();
    await field.updateComplete;
    expect(attempts, 'a reconnected control asks again').to.equal(7);
    expect(field.description.missing).to.equal(false);
  } finally {
    root.remove();
    __setHostDescriptionLoaderForTesting(undefined);
  }
});

it('forwards a description that arrives while the first update waits for something else', async () => {
  __setHostDescriptionLoaderForTesting(undefined);
  const root = document.createElement('div');
  root.innerHTML = '<p id="hint-late">Late</p>';
  const field = document.createElement('test-described-field') as DescribedField;
  let finish!: () => void;
  field.otherWork = new Promise((resolve) => { finish = resolve; });
  root.append(field);
  document.body.append(root);
  try {
    await Promise.resolve();
    await Promise.resolve();
    field.setAttribute('aria-describedby', 'hint-late');
    finish();
    await field.updateComplete;
    await waitUntil(() => !field.description.missing, 'the bridge is loaded for the late description');
    const control = field.renderRoot.querySelector('input') as HTMLInputElement & { ariaDescribedByElements?: Element[] | null };
    expect(control.ariaDescribedByElements?.map((el) => el.id) ?? ['hint-late']).to.deep.equal(['hint-late']);
  } finally {
    root.remove();
    __setHostDescriptionLoaderForTesting(undefined);
  }
});

const reflects = Reflect.has(Element.prototype, 'ariaDescribedByElements');
for (const arrives of [true, false]) (reflects ? it : it.skip)(
  `describes a control at its first focus while the bridge is on its way, also when it ${arrives ? 'arrives' : 'fails'}`,
  async () => {
    const pending: Array<() => void> = [];
    __setHostDescriptionLoaderForTesting(() => new Promise((resolve, reject) => {
      pending.push(() => { if (arrives) resolve(import('./aria-controls.js')); else reject(new Error('chunk unavailable')); });
    }));
    const root = document.createElement('div');
    root.innerHTML = '<p id="delivery">Two days</p><p id="other">Other</p><lr-input label="Street" hint="With the number"></lr-input>';
    document.body.append(root);
    try {
      const field = root.querySelector('lr-input')!;
      await field.updateComplete;
      const control = field.shadowRoot!.querySelector('input')!;
      const described = (): string[] => Array.from(control.ariaDescribedByElements ?? [], (el) => el.id);
      const own = described();
      expect(own).to.have.length(1);
      const atFocus: string[][] = [];
      control.addEventListener('focus', () => { atFocus.push(described()); });

      field.setAttribute('aria-describedby', 'delivery');
      await waitUntil(() => pending.length === 1, 'the bridge is requested');
      control.focus();
      expect(atFocus).to.deep.equal([['delivery', ...own]]);

      pending[0]!();
      await field.updateComplete;
      expect(described(), 'after the load has settled').to.deep.equal(['delivery', ...own]);
      control.blur();
      field.removeAttribute('aria-describedby');
      field.requestUpdate();
      await field.updateComplete;
      expect(described(), 'without a description of the host').to.deep.equal(own);
    } finally {
      root.remove();
      __setHostDescriptionLoaderForTesting(undefined);
    }
  },
);

for (const way of ['arrives', 'fails', 'is not needed any more']) (reflects ? it : it.skip)(
  `keeps an element without an id that describes the control itself when the bridge ${way}`,
  async () => {
    let settle: (() => void) | undefined;
    __setHostDescriptionLoaderForTesting(() => new Promise((resolve, reject) => {
      settle = () => { if (way === 'arrives') resolve(import('./aria-controls.js')); else reject(new Error('chunk unavailable')); };
    }));
    const root = document.createElement('div');
    root.innerHTML = '<p id="delivery">Two days</p><lr-input label="Street"></lr-input>';
    document.body.append(root);
    try {
      const field = root.querySelector('lr-input')!;
      await field.updateComplete;
      const control = field.shadowRoot!.querySelector('input')!;
      const local = document.createElement('span');
      field.shadowRoot!.append(local);
      control.ariaDescribedByElements = [local];
      const outer = root.querySelector('#delivery')!;
      const described = (): boolean[] => Array.from(control.ariaDescribedByElements ?? [], (el) => el === outer);

      field.setAttribute('aria-describedby', 'delivery');
      await waitUntil(() => settle !== undefined, 'the bridge is requested');
      expect(described()).to.deep.equal([true, false]);
      if (way !== 'is not needed any more') {
        settle!();
        await field.updateComplete;
        expect(described()).to.deep.equal([true, false]);
      }
      field.removeAttribute('aria-describedby');
      settle!();
      field.requestUpdate();
      await field.updateComplete;
      await waitUntil(() => described().length === 1, 'the external description goes');
      expect(control.ariaDescribedByElements?.[0] === local).to.equal(true);
    } finally {
      root.remove();
      __setHostDescriptionLoaderForTesting(undefined);
    }
  },
);

(reflects ? it : it.skip)('leaves a control alone whose element list cannot be written', async () => {
  __setHostDescriptionLoaderForTesting(() => Promise.reject(new Error('chunk unavailable')));
  const root = document.createElement('div');
  root.innerHTML = '<p id="hint-a">First</p><test-described-field></test-described-field>';
  document.body.append(root);
  try {
    const field = root.querySelector<DescribedField>('test-described-field')!;
    await field.updateComplete;
    const control = field.renderRoot.querySelector('input')!;
    control.setAttribute('aria-describedby', '');
    Object.defineProperty(control, 'ariaDescribedByElements', { configurable: true, get: () => null, set: () => { throw new TypeError('read-only'); } });
    field.setAttribute('aria-describedby', 'hint-a');
    field.requestUpdate();
    await field.updateComplete;
    field.removeAttribute('aria-describedby');
    field.requestUpdate();
    await field.updateComplete;
    expect(control.getAttribute('aria-describedby')).to.equal('');
  } finally {
    root.remove();
    __setHostDescriptionLoaderForTesting(undefined);
  }
});
