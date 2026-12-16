import { expect, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';

describe('LyraElement diagnostics', () => {
  it('warns once when a class declares deprecated aliases without installing their support', async () => {
    const warnings = await captureDevWarnings(() => {
      class UninstalledAliases extends LyraElement {
        protected static override deprecatedAliases = { oldName: 'newName' };
      }
      defineElement('uninstalled-aliases-probe', UninstalledAliases);
      void UninstalledAliases.observedAttributes;
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('UninstalledAliases').and.to.contain('installDeprecatedAliases()');
  });

  it('resolves the tokens of a theme class set on the component itself inside an application shadow root', async () => {
    defineElement('theme-class-probe', class extends LyraElement {});
    const app = document.body.appendChild(document.createElement('div'));
    const probe = document.createElement(tag('theme-class-probe')) as LyraElement;
    app.attachShadow({ mode: 'open' }).append(probe);
    try {
      await probe.updateComplete;
      const surface = (): string => getComputedStyle(probe).getPropertyValue('--lr-color-surface').trim();
      probe.className = 'plain lr-light';
      await waitUntil(() => surface() !== '');
      const light = surface();
      probe.className = 'plain lr-dark';
      expect(surface()).to.not.equal(light);
    } finally {
      app.remove();
    }
  });
});
