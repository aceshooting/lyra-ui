import { expect, fixture, html } from '@open-wc/testing';
import { readDiagramTheme } from './diagram-theme.js';

describe('diagram theme', () => {
  it('takes fonts, colors and the mode from the tokens of a connected element', async () => {
    const element = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-font: Example Sans; --lr-font-mono: Example Mono;
      --lr-color-surface: rgb(10, 10, 10)"></div>`);
    const theme = readDiagramTheme(element);
    expect([theme.font, theme.fontMono, theme.mode]).to.deep.equal(['Example Sans', 'Example Mono', 'dark']);
    element.style.setProperty('--lr-color-surface', 'rgb(250, 250, 250)');
    expect(readDiagramTheme(element).mode).to.equal('light');
  });

  it('uses the default fonts and light colors for an element whose document has no window', () => {
    const element = document.implementation.createHTMLDocument('').createElement('div');
    const theme = readDiagramTheme(element);
    expect([theme.font, theme.fontMono, theme.mode]).to.deep.equal(['system-ui, sans-serif', 'ui-monospace, monospace', 'light']);
    expect(theme.surface).to.equal('#ffffff');
  });
});
