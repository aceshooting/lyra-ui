import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-textarea.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-radio-group.js';
import '../components/lr-radio.js';
import '../components/lr-token-input.js';
import '../components/lr-rating.js';
import '../components/lr-file-input.js';
import '../components/lr-model-select.js';
import '../components/lr-voice-picker.js';
import '../components/lr-graph-query-builder.js';
import '../components/lr-date-time-input.js';

const TAGS = [
  'lr-input', 'lr-textarea', 'lr-select', 'lr-radio-group', 'lr-token-input', 'lr-rating',
  'lr-file-input', 'lr-model-select', 'lr-voice-picker', 'lr-graph-query-builder', 'lr-date-time-input',
] as const;

const disabledState = (el: Element): boolean => el.matches(':state(disabled)');

describe(':state(disabled) from the shared form-control paths', () => {
  for (const name of TAGS) {
    it(`${name} follows its own disabled property and an ancestor fieldset`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset></fieldset>`);
      const el = document.createElement(name) as HTMLElement & { disabled: boolean; updateComplete: Promise<unknown> };
      el.setAttribute('label', 'Field');
      fieldset.append(el);
      await el.updateComplete;
      expect(disabledState(el), 'initial').to.equal(false);

      el.disabled = true;
      await waitUntil(() => disabledState(el), 'own disabled did not publish the state');
      el.disabled = false;
      await waitUntil(() => !disabledState(el), 'own disabled did not clear the state');

      fieldset.disabled = true;
      await waitUntil(() => disabledState(el), 'fieldset disabled did not publish the state');
      expect(el.disabled).to.equal(false);
      fieldset.disabled = false;
      await waitUntil(() => !disabledState(el), 'fieldset re-enable did not clear the state');
    });
  }
});
