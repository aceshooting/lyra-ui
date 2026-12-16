import { expect, fixture, html } from '@open-wc/testing';
import { LyraInput } from '../components/lr-input.js';
import { LyraSwitch } from '../components/lr-switch.js';
import { getLyraEventTarget } from './event-target.js';

describe('getLyraEventTarget', () => {
  it('reads a live text edit and a committed switch toggle from Lit listeners', async () => {
    const text: string[] = [];
    const toggles: boolean[] = [];
    const form = await fixture(html`<form>
      <lr-input label="Name" @lr-input=${(event: Event) => {
        const input = getLyraEventTarget(event, LyraInput);
        if (input) text.push(input.value);
      }}></lr-input>
      <lr-switch @change=${(event: Event) => {
        const control = getLyraEventTarget(event, LyraSwitch);
        if (control) toggles.push(control.checked);
      }}>Enabled</lr-switch>
    </form>`);
    const input = form.querySelector('lr-input')!;
    const control = form.querySelector('lr-switch')!;
    await Promise.all([input.updateComplete, control.updateComplete]);
    const native = input.shadowRoot!.querySelector('input')!;
    native.value = 'Ada';
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    control.click();
    expect(text).to.deep.equal(['Ada']);
    expect(toggles).to.deep.equal([true]);
  });

  it('checks the visible target while bubbling through an ancestor or crossing its shadow root', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const control = document.createElement('lr-switch');
    root.append(control);
    const matches: boolean[] = [];
    root.addEventListener('change', event => {
      matches.push(getLyraEventTarget(event, LyraSwitch) === control);
      matches.push(getLyraEventTarget(event, LyraInput) === null);
    });
    host.addEventListener('change', event => {
      matches.push(getLyraEventTarget(event, LyraSwitch) === null);
      matches.push(getLyraEventTarget(event, HTMLDivElement) === host);
    });
    control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(matches).to.deep.equal([true, true, true, true]);
  });

  it('recognizes subclasses under another tag name and returns null before dispatch', () => {
    const name = 'test-event-target-input';
    if (!customElements.get(name)) customElements.define(name, class extends LyraInput {});
    const input = document.createElement(name);
    const event = new Event('input');
    expect(getLyraEventTarget(event, LyraInput) === null).to.equal(true);
    const matches: boolean[] = [];
    input.addEventListener('input', received => {
      matches.push(getLyraEventTarget(received, LyraInput) === input);
    });
    input.dispatchEvent(event);
    expect(matches).to.deep.equal([true]);
  });

  it('uses the defining constructor when a target is adopted from another window', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Control realm"></iframe>`);
    const foreignDocument = frame.contentDocument!;
    const foreignClass = foreignDocument.defaultView!.HTMLInputElement;
    const input = document.adoptNode(foreignDocument.createElement('input'));
    const matches: boolean[] = [];
    input.addEventListener('change', event => {
      matches.push(getLyraEventTarget(event, foreignClass) === input);
      matches.push(getLyraEventTarget(event, HTMLInputElement) === null);
    });
    input.dispatchEvent(new Event('change'));
    expect(matches).to.deep.equal([true, true]);
  });
});
