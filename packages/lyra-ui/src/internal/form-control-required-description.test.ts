import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-time-input.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-checkbox.js';
import '../components/lr-color-picker.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import type { LyraInput } from '../components/lr-input.js';

function description(control: Element): string {
  const root = control.getRootNode() as ShadowRoot;
  const nodes = control.ariaDescribedByElements
    ?? (control.getAttribute('aria-describedby')?.match(/\S+/g) ?? []).map((id) => root.getElementById(id));
  return nodes.map((node) => node?.textContent?.trim() ?? '').join(' ');
}

const controls = [
  ['lr-input', 'input', 'This field is required.', html`<lr-input label="Email" required></lr-input>`],
  ['lr-time-input', '[part~="input"]', 'This field is required.', html`<lr-time-input label="Start" required></lr-time-input>`],
  ['lr-checkbox-group', 'fieldset', 'Select at least one option.', html`<lr-checkbox-group label="Topics" required><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`],
  ['lr-color-picker', '[part="trigger"]', 'This field is required.', html`<lr-color-picker label="Accent" required></lr-color-picker>`],
  ['lr-select', '[part="trigger"]', 'This field is required.', html`<lr-select label="Choice" required auto-commit-single-option><lr-option value="one">One</lr-option></lr-select>`],
] as const;

for (const [tag, target, message, template] of controls) {
  it(`${tag} describes a failed required field once`, async () => {
    const el = await fixture<LyraInput>(template);
    const control = el.shadowRoot!.querySelector(target)!;
    const count = (): number => description(control).split(message).length - 1;
    expect(count(), 'no error').to.equal(1);

    el.errorText = ` ${message} `;
    await el.updateComplete;
    expect(count(), 'error-text').to.equal(1);

    // Without `aria-required`, the description is the only sign of requiredness beside another error.
    el.errorText = 'Rejected by the server';
    await el.updateComplete;
    const exposed = tag === 'lr-input' || tag === 'lr-time-input';
    expect(count(), 'unrelated error').to.equal(exposed ? 0 : 1);
    expect(control.matches('[aria-required="true"]') || control.querySelector('[aria-required="true"]') !== null).to.equal(exposed);

    el.errorText = '';
    await el.updateComplete;
    expect(count(), 'error cleared').to.equal(1);
  });
}
