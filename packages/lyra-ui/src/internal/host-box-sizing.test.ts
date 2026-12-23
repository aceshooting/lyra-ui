import { expect, fixture, html } from '@open-wc/testing';
import { css, html as litHtml } from 'lit';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';

class BoxSizingHost extends LyraElement {
  static override styles = [LyraElement.styles, css`.content { box-sizing: content-box; }`];
  override render() {
    return litHtml`<div class="content"><span></span></div>`;
  }
}
customElements.define(tag('box-sizing-host-test'), BoxSizingHost);

it('sizes every shadow element with border-box, whatever its host or parent uses', async () => {
  const host = await fixture<BoxSizingHost>(
    html`<lr-box-sizing-host-test style="box-sizing: content-box"></lr-box-sizing-host-test>`,
  );
  const content = host.renderRoot.querySelector('.content')!;
  const inner = content.querySelector('span')!;
  expect(getComputedStyle(host).boxSizing).to.equal('content-box');
  expect(getComputedStyle(content).boxSizing, 'a component rule still wins').to.equal('content-box');
  for (const pseudo of [null, '::before', '::after']) {
    expect(getComputedStyle(inner, pseudo).boxSizing, `inner ${pseudo ?? 'element'}`).to.equal('border-box');
  }
});
