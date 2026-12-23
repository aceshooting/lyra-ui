import { expect } from '@open-wc/testing';
import { collectFormErrors } from './form-summary.js';

class FormSummaryHostile extends HTMLElement {
  static formAssociated = true;
  readonly internals = this.attachInternals();
  constructor() {
    super();
    this.internals.setValidity({ customError: true }, 'Broken');
  }
  get validity(): ValidityState { return this.internals.validity; }
}
customElements.define('form-summary-hostile', FormSummaryHostile);

const fail = { configurable: true, get(): never { throw new Error('hostile getter'); } };

function form(markup: string): HTMLFormElement {
  const element = document.createElement('form');
  element.innerHTML = markup;
  document.body.append(element);
  return element;
}

describe('collectFormErrors with controls that throw', () => {
  it('falls back per field instead of failing the summary', () => {
    const host = form(`
      <label>Wrapped <span hidden>secret</span><span aria-label="spoken">x</span><style>.a{}</style><!-- c -->
        <form-summary-hostile name="wrapped"></form-summary-hostile></label>
      <form-summary-hostile name="slotted"><b slot="label">Slotted</b></form-summary-hostile>
      <form-summary-hostile name="checked">Accept <i>terms</i></form-summary-hostile>
      <form-summary-hostile name="hinted" placeholder=" Hint  text "></form-summary-hostile>
      <form-summary-hostile name="referenced" aria-labelledby="missing form-summary-ref"></form-summary-hostile>
      <p id="form-summary-ref">Referenced</p>`);
    try {
      const controls = [...host.querySelectorAll<FormSummaryHostile>('form-summary-hostile')];
      for (const control of controls) {
        for (const key of ['name', 'label', 'validationMessage', 'form', 'labels']) Object.defineProperty(control, key, fail);
        Object.defineProperty(control, 'errorText', { configurable: true, value: ' Fix  this ' });
      }
      Object.defineProperty(controls[2]!, 'checked', { value: false });
      const errors = collectFormErrors(host);
      expect(errors.map(({ name, label, message }) => [name, label, message])).to.deep.equal([
        ['wrapped', 'Wrapped spoken', 'Fix this'], ['slotted', 'Slotted', 'Fix this'],
        ['checked', 'Accept terms', 'Fix this'], ['hinted', 'Hint text', 'Fix this'], ['referenced', 'Referenced', 'Fix this'],
      ]);
      Object.defineProperty(controls[0]!, 'willValidate', fail);
      Object.defineProperty(controls[1]!, 'validity', fail);
      Object.defineProperty(controls[2]!, 'validity', { value: null });
      expect(collectFormErrors(host).map(error => error.name)).to.deep.equal(['hinted', 'referenced']);
      expect(collectFormErrors(host, { maxControls: 4 }).map(error => error.name)).to.deep.equal(['hinted']);
    } finally {
      host.remove();
    }
  });

  it('ignores an id lookup that answers with something other than a node', () => {
    const container = document.createElement('div');
    const root = container.attachShadow({ mode: 'open' });
    root.innerHTML = '<form><input required aria-labelledby="x" placeholder="Fallback"></form>';
    Object.defineProperty(root, 'getElementById', { value: () => ({}) });
    document.body.append(container);
    try {
      expect(collectFormErrors(root.querySelector('form')!)[0]!.label).to.equal('Fallback');
    } finally {
      container.remove();
    }
  });

  it('returns nothing for a value that is not a form', () => {
    for (const value of [null, {}, document.createElement('div')]) expect(collectFormErrors(value as unknown as HTMLFormElement).length).to.equal(0);
  });
});
