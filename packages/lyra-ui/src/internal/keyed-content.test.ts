import { expect, fixture, html } from '@open-wc/testing';
import { nothing, render } from 'lit';
import { AsyncDirective, directive } from 'lit/async-directive.js';
import { ref } from 'lit/directives/ref.js';
import { keyedContent } from './keyed-content.js';

const log: string[] = [];
const tracked = directive(class extends AsyncDirective {
  private name = '';
  render(name: string): string { return (this.name = name); }
  protected override disconnected(): void { log.push(`gone ${this.name}`); }
});

describe('keyedContent', () => {
  let host: HTMLElement;
  beforeEach(async () => {
    log.length = 0;
    host = await fixture<HTMLElement>(html`<div></div>`);
  });

  it('keeps the elements of a key and replaces them for another key', () => {
    const show = (key: string, text: string) => render(html`${keyedContent(key, html`<p>${text}</p>`)}`, host);
    show('a', 'one');
    const first = host.querySelector('p')!;
    show('a', 'two');
    expect(host.querySelector('p') === first).to.equal(true);
    expect(first.textContent).to.equal('two');
    show('b', 'three');
    expect(host.querySelector('p') === first).to.equal(false);
    expect(first.isConnected).to.equal(false);
    expect(host.textContent!.trim()).to.equal('three');
  });

  it('keeps the elements of a NaN key', () => {
    const show = () => render(html`${keyedContent(Number.NaN, html`<p>row</p>`)}`, host);
    show();
    const first = host.querySelector('p')!;
    show();
    expect(host.querySelector('p') === first).to.equal(true);
  });

  it('keeps the elements when a zero key changes its sign', () => {
    const show = (key: number) => render(html`${keyedContent(key, html`<p>row</p>`)}`, host);
    show(0);
    const first = host.querySelector('p')!;
    show(-0);
    expect(host.querySelector('p') === first).to.equal(true);
    show(1);
    expect(host.querySelector('p') === first).to.equal(false);
  });

  it('tells refs and async directives of the old content that it is gone, once', () => {
    const refs = new Map(['a', 'b'].map(key => [key, (element?: Element) => { log.push(`${key} ${element ? 'set' : 'unset'}`); }]));
    const show = (key: string) => render(html`${keyedContent(key, html`<p ${ref(refs.get(key))}>${tracked(key)}</p>`)}`, host);
    show('a');
    show('a');
    expect(log).to.deep.equal(['a set']);
    show('b');
    expect(log.slice(1).sort()).to.deep.equal(['a unset', 'b set', 'gone a']);
    render(nothing, host);
    expect(log.slice(4).sort()).to.deep.equal(['b unset', 'gone b']);
  });

  it('gives content that is itself a directive a new instance per key', () => {
    const show = (key: string) => render(html`${keyedContent(key, tracked(key))}`, host);
    show('a');
    show('b');
    expect(log).to.deep.equal(['gone a']);
    expect(host.textContent!.trim()).to.equal('b');
  });

  it('recycles elements across keys when recycle is true and preserves the active element when switching back to keyed mode', () => {
    const show = (key: string, text: string, recycle: boolean) =>
      render(html`${keyedContent(key, html`<p>${text}</p>`, recycle)}`, host);
    show('a', 'one', true);
    const first = host.querySelector('p')!;
    show('b', 'two', true);
    expect(host.querySelector('p') === first).to.equal(true);
    expect(first.textContent).to.equal('two');
    // Turning keyed isolation back on for the same active key preserves the mounted element.
    show('b', 'two-updated', false);
    expect(host.querySelector('p') === first).to.equal(true);
    expect(first.textContent).to.equal('two-updated');
    // A subsequent key change under keyed mode replaces it cleanly.
    show('c', 'three', false);
    expect(host.querySelector('p') === first).to.equal(false);
    expect(first.isConnected).to.equal(false);
    expect(host.textContent!.trim()).to.equal('three');
  });
});
