import { expect } from '@open-wc/testing';
import { installCustomErrorProperty } from './direct-form-associated.js';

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
});
