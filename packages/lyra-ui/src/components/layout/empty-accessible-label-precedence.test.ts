import { expect, fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../lr-navigation-menu.js';
import '../lr-responsive-panel.js';
import '../lr-stepper.js';
import '../lr-tab-group.js';
import '../lr-widget.js';

type Named = HTMLElement & { accessibleLabel: string | null; updateComplete: Promise<unknown> };

const cases: readonly (readonly [string, () => TemplateResult, string])[] = [
  ['lr-navigation-menu', () => html`<lr-navigation-menu></lr-navigation-menu>`, 'nav'],
  ['lr-responsive-panel', () => html`<lr-responsive-panel mode="overlay" open>Body</lr-responsive-panel>`, '[part="panel"]'],
  ['lr-stepper', () => html`<lr-stepper></lr-stepper>`, '[role="list"]'],
  ['lr-tab-group', () => html`<lr-tab-group></lr-tab-group>`, '[role="tablist"]'],
  ['lr-widget', () => html`<lr-widget fullscreen>Body</lr-widget>`, '[part="base"]'],
];

for (const [name, template, target] of cases) {
  it(`${name} lets an empty accessibleLabel opt out only without a host aria-label`, async () => {
    const el = await fixture<Named>(template());
    const label = (): string | null | undefined => {
      const root = el.shadowRoot!;
      return (root.querySelector('dialog[aria-label]') ?? root.querySelector(target))?.getAttribute('aria-label');
    };
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(label(), 'property only').to.equal('');
    el.setAttribute('aria-label', 'Host name');
    await el.updateComplete;
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(label(), 'host attribute wins').to.equal('Host name');
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(label(), 'empty host attribute').to.equal('');
  });
}
