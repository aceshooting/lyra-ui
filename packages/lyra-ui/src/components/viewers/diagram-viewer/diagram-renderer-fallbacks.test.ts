import { expect } from '@open-wc/testing';
import {
  createMermaidDiagramRenderer,
  detectDiagramFormat,
  DiagramSyntaxError,
  registerDiagramRenderer,
  resolveDiagramSvg,
  sanitizeDiagramSvg,
  unregisterDiagramRenderer,
  type LyraDiagramRenderer,
  type LyraDiagramTheme,
} from './diagram-renderer.js';

const theme: LyraDiagramTheme = {
  mode: 'light', surface: 'rgb(255, 255, 255)', surfaceRaised: 'rgb(250, 250, 250)', text: 'rgb(1, 2, 3)', textQuiet: 'rgb(90, 90, 90)',
  border: 'rgb(200, 200, 200)', brand: 'rgb(0, 0, 200)', brandQuiet: 'rgb(220, 220, 255)', onBrand: 'rgb(255, 255, 255)', font: 'serif', fontMono: 'monospace',
};
const context = { theme, direction: 'ltr', locale: 'en' } as const;
const parse = (svg: string): SVGSVGElement => new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement as unknown as SVGSVGElement;
const size = async (code: string): Promise<{ width: number; height: number }> => {
  const [, , width, height] = parse((await resolveDiagramSvg(code, 'auto', context)).svg).getAttribute('viewBox')!.split(' ').map(Number);
  return { width: width!, height: height! };
};

describe('diagram renderer fallbacks', () => {
  afterEach(() => { unregisterDiagramRenderer('mermaid'); });

  it('lays out a flowchart without a direction, and one with TB, from top to bottom', async () => {
    const chart = (header: string): string => `${header}\nA[One] --> B[Two]\nB --> C[Three]`;
    const down = await size(chart('flowchart TD'));
    expect(await size(chart('flowchart'))).to.deep.equal(down);
    expect(await size(chart('graph TB'))).to.deep.equal(down);
    const across = await size(chart('graph LR'));
    expect(down.height).to.be.greaterThan(down.width);
    expect(across.width).to.be.greaterThan(across.height);
  });

  it('dashes only the messages written with a dashed arrow, and accepts an empty message', async () => {
    const { svg, format } = await resolveDiagramSvg('sequenceDiagram\nA->>B: Ask\nB -->> A:', 'auto', context);
    expect(format).to.equal('sequence');
    expect(svg.split('stroke-dasharray="6 4"').length - 1).to.equal(1);
    expect(parse(svg).textContent).to.include('Ask');
  });

  it('draws dashed sequence arrows written without spaces, also from a hyphenated name', async () => {
    const source = 'sequenceDiagram\nA->>web-api: Ask\nweb-api-->>A: Answer\nA-->web-api: Done';
    const { svg } = await resolveDiagramSvg(source, 'auto', context);
    expect(svg.split('stroke-dasharray="6 4"').length - 1).to.equal(2);
    expect(svg).to.not.match(/web-api-[^-A-Za-z]|>A-</);
  });

  it('replaces theme colors and fonts that are not safe in markup', async () => {
    const unsafe = { ...theme, surface: 'url(https://example.test/x)', text: '"><script>', brand: '', font: '<>', fontMono: '' };
    const { svg } = await resolveDiagramSvg('flowchart TD\nA[One] --> B[Two]', 'auto', { ...context, theme: unsafe });
    expect(svg).to.not.include('example.test');
    expect(svg).to.not.include('<script');
    expect(parse(svg).textContent).to.include('One');
  });

  it('tells Mermaid which color scheme is in use', async () => {
    const themes: unknown[] = [];
    const render = createMermaidDiagramRenderer({ initialize: (config: Record<string, unknown>) => { themes.push(config['theme']); }, render: () => ({ svg: '<svg></svg>' }) });
    for (const mode of ['light', 'dark'] as const) await render('pie', { ...context, format: 'mermaid', theme: { ...theme, mode } });
    expect(themes).to.deep.equal(['default', 'dark']);
  });

  it('treats a renderer that returns no markup as an empty drawing', async () => {
    registerDiagramRenderer('mermaid', (() => undefined) as unknown as LyraDiagramRenderer);
    expect(await resolveDiagramSvg('flowchart TD\nA --> B', 'auto', context)).to.deep.equal({ svg: '', format: 'mermaid' });
    expect(await resolveDiagramSvg('pie', 'mermaid', context)).to.deep.equal({ svg: '', format: 'mermaid' });
  });

  it('refuses source that holds only comments', async () => {
    expect(detectDiagramFormat('%% nothing here\n\n', 'auto')).to.equal('mermaid');
    let failure: unknown;
    try { await resolveDiagramSvg('%% nothing here', 'mermaid', context); } catch (error) { failure = error; }
    expect(failure instanceof DiagramSyntaxError).to.equal(true);
  });
});

describe('diagram syntax edges', () => {
  it('rejects a shaped node whose identifier is not a word', async () => {
    let failure: unknown;
    try { await resolveDiagramSvg('flowchart TD\nA --> b c[Text]', 'auto', context); } catch (error) { failure = error; }
    expect(failure instanceof DiagramSyntaxError).to.equal(true);
  });

  it('rejects an edge label that has no text after its opener', async () => {
    let failure: unknown;
    try { await resolveDiagramSvg('flowchart TD\nA -- ', 'flowchart', context); } catch (error) { failure = error; }
    expect(failure instanceof DiagramSyntaxError).to.equal(true);
  });

  it('reads sizes in plain or pixel numbers only and falls back to the view box', () => {
    const passthrough = { sanitize: (markup: string) => markup } as unknown as Parameters<typeof sanitizeDiagramSvg>[0];
    const measure = (attributes: string) => {
      const { width, height } = sanitizeDiagramSvg(passthrough, `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><g></g></svg>`, document);
      return [width, height];
    };
    expect(measure('width="40px" height="20"')).to.deep.equal([40, 20]);
    expect(measure('width="50%" height="0" viewBox="0 0 30 15"')).to.deep.equal([30, 15]);
    expect(measure('width="50%" height="2em"')).to.deep.equal([null, null]);
  });
});
