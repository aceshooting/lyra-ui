import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import '../components/lr-app-rail-item.js';
import '../components/lr-divider.js';
import '../components/lr-empty.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-toast-item.js';
import '../components/lr-tree-item.js';
import '../components/lr-usage-badge.js';
import '../components/lr-chip.js';
import '../components/lr-tag.js';
import '../components/lr-card.js';
import '../components/lr-widget.js';
import '../components/lr-progress-bar.js';
import '../components/lr-progress-ring.js';

const surfaces = [
  { tag: 'lr-chip', attribute: 'removable', selector: '[part~="remove-button"]' },
  { tag: 'lr-tag', attribute: 'with-remove', selector: '[part~="remove-button"]' },
  { tag: 'lr-card', attribute: 'actionable', selector: '[part="activation-button"]' },
  { tag: 'lr-widget', attribute: 'fullscreen', selector: '[part="base"]', slot: 'label' },
  { tag: 'lr-progress-bar', attribute: '', selector: '[role="progressbar"]' },
  { tag: 'lr-progress-ring', attribute: '', selector: '[role="progressbar"]' },
] as const;

describe('live composed labels', () => {
  for (const surface of surfaces) {
    for (const lazy of [false, true]) {
      it(`${surface.tag} refreshes after ${lazy ? 'custom-element upgrade' : 'shadow text mutation'}`, async () => {
        const wrapper = await fixture<HTMLElement>(html`<div></div>`);
        const host = document.createElement(surface.tag);
        if (surface.attribute) host.setAttribute(surface.attribute, '');
        const childName = `test-live-label-${crypto.randomUUID()}`;
        const child = document.createElement(lazy ? childName : 'span');
        if ('slot' in surface) child.slot = surface.slot;
        if (!lazy) child.attachShadow({ mode: 'open' }).innerHTML = '<span>Alpha</span>';
        host.append(child);
        wrapper.append(host);
        const label = () => host.shadowRoot?.querySelector(surface.selector)?.getAttribute('aria-label') ?? '';
        if (lazy) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          customElements.define(childName, class extends HTMLElement {
            constructor() {
              super();
              this.attachShadow({ mode: 'open' }).innerHTML = '<span>Beta</span>';
            }
          });
        } else {
          await waitUntil(() => label().includes('Alpha'), 'initial composed label was not sampled');
          child.shadowRoot!.innerHTML = '<span>Beta</span>';
        }
        await waitUntil(() => label().includes('Beta'), 'changed composed label stayed stale');
        expect(label()).not.to.include('Alpha');
      });
    }
  }
});

describe('slotted label references inside hidden wrappers', () => {
  for (const [tag, slot, selector] of [
    ['lr-usage-badge', 'details', '[part="tooltip"] .sr-only'],
    ['lr-widget', 'label', '[part="collapse-button"]'],
    ['lr-responsive-panel', 'header', '[part="panel"]'],
    ['lr-empty', 'heading', `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`],
    ['lr-toast-item', '', '[part="close-button"]'],
    ['lr-tree-item', '', ''],
    ['lr-app-rail-item', '', '[part="toggle"]'],
    ['lr-progress-bar', '', '[role="progressbar"]'],
    ['lr-divider', '', '[role="separator"]'],
  ] as const) {
    it(`${tag} distinguishes a hidden reference from a hidden descendant`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      wrapper.hidden = tag !== 'lr-usage-badge' && tag !== 'lr-empty' && tag !== 'lr-toast-item';
      const host = document.createElement(tag);
      if (tag === 'lr-usage-badge') host.setAttribute('tokens-in', '100');
      if (tag === 'lr-widget') host.setAttribute('collapsible', '');
      if (tag === 'lr-responsive-panel') host.setAttribute('mode', 'overlay');
      if (tag === 'lr-app-rail-item') host.append(Object.assign(document.createElement('span'), { slot: 'children' }));
      if (tag === 'lr-divider') host.setAttribute('with-label', '');
      wrapper.append(host);
      // The first assignment reaches the slot before its hidden wrapper has updated.
      await host.updateComplete;
      const label = document.createElement('b');
      label.slot = slot;
      label.setAttribute('aria-labelledby', 'local explicit');
      label.innerHTML = '<span id="local">Cache<i hidden>extra</i></span><span id="explicit" hidden>hit</span>';
      host.append(label);
      const read = () => {
        if ('nodeLabel' in host) return host.nodeLabel;
        if (tag === 'lr-empty') return document.querySelector(selector)?.textContent;
        const target = host.shadowRoot?.querySelector(selector);
        return tag === 'lr-usage-badge' ? target?.textContent : target?.getAttribute('aria-label');
      };
      await waitUntil(() => read()?.includes('Cache'), `${tag} did not expose its label`);
      expect(read()).to.include('hit').and.not.include('extra');
    });
  }
});
