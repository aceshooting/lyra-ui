import { expect } from '@open-wc/testing';
import { installCustomErrorProperty, setFormOwner } from './direct-form-associated.js';

class DirectErrorProbe extends HTMLElement {
  message = '';
  updates: unknown[] = [];
  onReset?: () => void;
  setCustomValidity(message: string): void { this.message = message; }
  resetValidity(): void { this.onReset?.(); this.setCustomValidity(''); }
  requestUpdate(_name?: PropertyKey, old?: unknown): void { this.updates.push(old); }
}
customElements.define('lr-direct-error-probe', DirectErrorProbe);

const install = installCustomErrorProperty as unknown as (host: DirectErrorProbe, message: () => string) => void;

it('reflects a custom error once however often it is installed or reset', () => {
  const host = document.createElement('lr-direct-error-probe') as DirectErrorProbe & { customError: string | null };
  install(host, () => host.message);
  install(host, () => 'second');
  host.customError = 'Taken';
  expect([host.customError, host.getAttribute('custom-error')]).to.deep.equal(['Taken', 'Taken']);
  // A reset that calls itself, as a listener of its own update could, runs once.
  let resets = 0;
  host.onReset = () => { resets += 1; host.resetValidity(); };
  host.resetValidity();
  expect(resets).to.equal(1);
  expect([host.customError, host.hasAttribute('custom-error')]).to.deep.equal([null, false]);
  expect(host.updates).to.deep.equal([null, 'Taken']);
  // Accessor and wrapped validity methods live on the class prototype rather than as per-instance
  // own properties, avoiding per-instance hidden-class transitions.
  expect(Object.hasOwn(host, 'customError')).to.equal(false);
  expect(Object.hasOwn(host, 'setCustomValidity')).to.equal(false);
  expect(Object.hasOwn(host, 'resetValidity')).to.equal(false);
});

it('isolates per-instance custom error readers across multiple instances sharing one prototype', () => {
  const first = document.createElement('lr-direct-error-probe') as DirectErrorProbe & { customError: string | null };
  const second = document.createElement('lr-direct-error-probe') as DirectErrorProbe & { customError: string | null };
  install(first, () => first.message);
  install(second, () => second.message);
  first.customError = 'First error';
  expect(first.customError).to.equal('First error');
  expect(second.customError).to.equal(null);
  expect(second.hasAttribute('custom-error')).to.equal(false);

  // An instance of the same class that did not install customError still forwards native calls.
  const plain = document.createElement('lr-direct-error-probe') as DirectErrorProbe & { customError: string | null };
  plain.setCustomValidity('Direct');
  expect(plain.message).to.equal('Direct');
  expect(plain.customError).to.equal(null);
  plain.resetValidity();
  expect(plain.message).to.equal('');

  // A host with an own setCustomValidity property falls back to instance-level installation.
  const shadowed = document.createElement('lr-direct-error-probe') as DirectErrorProbe & { customError: string | null };
  shadowed.setCustomValidity = (next: string) => { shadowed.message = `own:${next}`; };
  install(shadowed, () => shadowed.message);
  expect(Object.hasOwn(shadowed, 'customError')).to.equal(true);
  shadowed.customError = 'Custom';
  expect(shadowed.customError).to.equal('own:Custom');
  expect(shadowed.getAttribute('custom-error')).to.equal('own:Custom');
});

it('lets a subclass override call the inherited method, whichever class was installed first', () => {
  class Parent extends DirectErrorProbe {}
  class Translated extends Parent {
    override setCustomValidity(message: string): void { super.setCustomValidity(message && `translated:${message}`); }
    override resetValidity(): void { super.resetValidity(); }
  }
  customElements.define('lr-direct-error-parent-probe', Parent);
  customElements.define('lr-direct-error-translated-probe', Translated);
  const parent = document.createElement('lr-direct-error-parent-probe') as DirectErrorProbe;
  install(parent, () => parent.message);
  const host = document.createElement('lr-direct-error-translated-probe') as DirectErrorProbe & { customError: string | null };
  install(host, () => host.message);
  host.setCustomValidity('Bad');
  expect([host.message, host.customError, host.getAttribute('custom-error')])
    .to.deep.equal(['translated:Bad', 'translated:Bad', 'translated:Bad']);
  host.resetValidity();
  expect([host.message, host.customError, host.hasAttribute('custom-error')]).to.deep.equal(['', null, false]);
  expect(host.updates, 'one update per call').to.deep.equal([null, 'translated:Bad']);
});

it('names a form that has a field called id by its own id', () => {
  const host = document.createElement('div');
  const form = document.createElement('form');
  form.innerHTML = '<input name="id">';
  setFormOwner(host, form);
  expect(host.hasAttribute('form'), 'a form without an id').to.equal(false);
  form.setAttribute('id', 'order');
  setFormOwner(host, form);
  expect(host.getAttribute('form')).to.equal('order');
  setFormOwner(host, null);
  expect(host.hasAttribute('form')).to.equal(false);
});
