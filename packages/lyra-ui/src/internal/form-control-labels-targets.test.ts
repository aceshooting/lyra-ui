import { expect } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { deepActiveElementIn } from './active-element.js';
import { VALIDITY_ANCHOR } from './anchored-validity.js';
import { ExternalLabelController } from './form-control-labels.js';
import { resolveExternalLabels } from './form-control-label-core.js';

type LabelHost = HTMLElement & ReactiveControllerHost & { anchor: HTMLElement | null };

let nextId = 0;

/** A control whose host declares the surface that a label should name. */
function labelled(markup: string): { host: LabelHost; shadow: ShadowRoot; label: HTMLLabelElement; controller: ExternalLabelController; remove(): void } {
  const host = Object.assign(document.createElement('div'), {
    anchor: null as HTMLElement | null,
    addController() {}, removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true),
  }) as LabelHost;
  Object.defineProperty(host, VALIDITY_ANCHOR, { value: () => host.anchor });
  host.id = `label-target-host-${++nextId}`;
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = markup;
  host.anchor = shadow.querySelector('[data-anchor]');
  const label = document.createElement('label');
  label.htmlFor = host.id;
  label.textContent = 'Field';
  document.body.append(label, host);
  const controller = new ExternalLabelController(host);
  return { host, shadow, label, controller, remove() { controller.hostDisconnected(); label.remove(); host.remove(); } };
}
const microtasks = (): Promise<void> => new Promise(resolve => { setTimeout(resolve); });

describe('external label targets', () => {
  const unavailable: ReadonlyArray<readonly [string, string]> = [
    ['inside an aria-hidden region', '<div aria-hidden="true"><div data-anchor role="textbox"></div></div>'],
    ['inside an inert region', '<div inert><div data-anchor role="textbox"></div></div>'],
    ['inside an undisplayed region', '<div style="display:none"><div data-anchor role="textbox"></div></div>'],
    ['out of the tab order', '<div data-anchor role="textbox" tabindex="-1"></div>'],
    ['without a role or focus', '<div data-anchor></div>'],
  ];
  for (const [name, anchor] of unavailable) {
    it(`names the rendered control instead of an anchor ${name}`, () => {
      const field = labelled(`<input disabled>${anchor}`);
      try {
        field.controller.hostConnected();
        expect(field.shadow.querySelector('input')!.getAttribute('aria-label')).to.equal('Field');
        expect(field.shadow.querySelector('[data-anchor]')!.hasAttribute('aria-label')).to.equal(false);
      } finally { field.remove(); }
    });
  }

  it('names and focuses a focusable anchor, and the input once the anchor stops rendering', async () => {
    const field = labelled('<input><div data-anchor tabindex="0">Surface</div>');
    try {
      field.controller.hostConnected();
      const anchor = field.shadow.querySelector<HTMLElement>('[data-anchor]')!;
      const input = field.shadow.querySelector('input')!;
      expect([anchor.getAttribute('aria-label'), input.hasAttribute('aria-label')]).to.deep.equal(['Field', false]);
      field.label.click();
      await microtasks();
      expect(deepActiveElementIn(document) === anchor).to.equal(true);
      anchor.blur();
      anchor.style.visibility = 'hidden';
      field.label.click();
      await microtasks();
      expect(deepActiveElementIn(document) === input).to.equal(true);
    } finally { field.remove(); }
  });

  it('names a disabled focusable anchor surface that cannot take focus yet', () => {
    const field = labelled('<button disabled>Tool</button><div data-anchor tabindex="0" style="visibility:hidden">Surface</div>');
    try {
      field.controller.hostConnected();
      expect(field.shadow.querySelector('[data-anchor]')!.getAttribute('aria-label')).to.equal('Field');
    } finally { field.remove(); }
  });

  it('names the nested component that renders the focus target in its own shadow tree', () => {
    const field = labelled('<div data-nested></div>');
    try {
      const nested = field.shadow.querySelector<HTMLElement>('[data-nested]')!;
      nested.attachShadow({ mode: 'open' }).innerHTML = '<input>';
      field.controller.hostConnected();
      expect(nested.getAttribute('aria-label')).to.equal('Field');
      expect(nested.shadowRoot!.querySelector('input')!.hasAttribute('aria-label')).to.equal(false);
      field.label.remove();
      field.controller.hostUpdated();
      expect(nested.hasAttribute('aria-label')).to.equal(false);
    } finally { field.remove(); }
  });

  it('activates the control from static content with a document role or an unknown namespace', async () => {
    const field = labelled('<input>');
    try {
      field.controller.hostConnected();
      const input = field.shadow.querySelector('input')!;
      const note = Object.assign(document.createElement('span'), { textContent: 'note' });
      note.setAttribute('role', 'note presentation');
      const foreign = document.createElementNS('urn:lyra-test', 'mark');
      field.label.append(note, foreign);
      for (const target of [note, foreign]) {
        input.blur();
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
        await microtasks();
        expect(deepActiveElementIn(document) === input, target.localName).to.equal(true);
      }
    } finally { field.remove(); }
  });

  it('takes no name from a label without text, and drops the one it had', () => {
    const field = labelled('<input data-anchor>');
    const input = field.shadow.querySelector('input')!;
    try {
      field.controller.hostConnected();
      expect(input.getAttribute('aria-label')).to.equal('Field');
      field.label.textContent = ' ';
      field.controller.hostDisconnected();
      field.controller.hostConnected();
      field.controller.hostUpdated();
      expect(input.hasAttribute('aria-label')).to.equal(false);
    } finally { field.remove(); }
  });

  it('names the focusable child of a control that has no shadow root', () => {
    const host = Object.assign(document.createElement('div'), {
      id: `label-target-host-${++nextId}`,
      addController() {}, removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true),
    }) as HTMLElement & ReactiveControllerHost;
    host.innerHTML = '<input>';
    const label = Object.assign(document.createElement('label'), { htmlFor: host.id, textContent: 'Light' });
    document.body.append(label, host);
    const controller = new ExternalLabelController(host);
    try {
      controller.hostConnected();
      expect(host.querySelector('input')!.getAttribute('aria-label')).to.equal('Light');
    } finally {
      controller.hostDisconnected();
      expect(host.querySelector('input')!.hasAttribute('aria-label')).to.equal(false);
      label.remove();
      host.remove();
    }
  });

  it('resolves explicit and wrapping labels in a tree that is not in the document', () => {
    const tree = document.createElement('div');
    tree.innerHTML = '<label for="detached-host">A</label><label for="other">B</label><label id="wrap"><span><i id="detached-host"></i></span></label><b id="other"></b>';
    const host = tree.querySelector<HTMLElement>('#detached-host')!;
    expect(resolveExternalLabels(host).map(label => label.textContent)).to.have.members(['', 'A']);
  });
});
