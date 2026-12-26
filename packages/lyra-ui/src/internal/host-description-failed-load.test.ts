import { expect } from '@open-wc/testing';
import { LitElement, html } from 'lit';
import { HostDescription, __setHostDescriptionLoaderForTesting } from './host-description.js';

class DescribedField extends LitElement {
  readonly description = new HostDescription(this, () => this.renderRoot.querySelector('input'));
  protected override async scheduleUpdate(): Promise<unknown> {
    await this.description.pending();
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

    online = true;
    field.remove();
    root.append(field);
    field.requestUpdate();
    await field.updateComplete;
    expect(attempts, 'a reconnected control asks again').to.equal(3);
    expect(field.description.missing).to.equal(false);
  } finally {
    root.remove();
    __setHostDescriptionLoaderForTesting(undefined);
  }
});
