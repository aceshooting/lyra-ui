import { resolvePeerProfiles } from './peer-profiles.mjs';

const BROWSER_CONTRACT_DEADLINE_MS = 90_000;
const DOCX_BASE64 = 'UEsDBAoAAAAAAIqV71wxpqS4OgIAADoCAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04IiBzdGFuZGFsb25lPSJ5ZXMiPz4KPFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPgogIDxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+CiAgPERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz4KICA8T3ZlcnJpZGUgUGFydE5hbWU9Ii93b3JkL2RvY3VtZW50LnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC53b3JkcHJvY2Vzc2luZ21sLmRvY3VtZW50Lm1haW4reG1sIi8+CiAgPE92ZXJyaWRlIFBhcnROYW1lPSIvd29yZC9zdHlsZXMueG1sIiBDb250ZW50VHlwZT0iYXBwbGljYXRpb24vdm5kLm9wZW54bWxmb3JtYXRzLW9mZmljZWRvY3VtZW50LndvcmRwcm9jZXNzaW5nbWwuc3R5bGVzK3htbCIvPgo8L1R5cGVzPlBLAwQKAAAAAACKle9cAAAAAAAAAAAAAAAABgAAAF9yZWxzL1BLAwQKAAAAAACKle9cIBuG6i4BAAAuAQAACwAAAF9yZWxzLy5yZWxzPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8UmVsYXRpb25zaGlwcyB4bWxucz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3BhY2thZ2UvMjAwNi9yZWxhdGlvbnNoaXBzIj4KICA8UmVsYXRpb25zaGlwIElkPSJySWQxIiBUeXBlPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvb2ZmaWNlRG9jdW1lbnQvMjAwNi9yZWxhdGlvbnNoaXBzL29mZmljZURvY3VtZW50IiBUYXJnZXQ9IndvcmQvZG9jdW1lbnQueG1sIi8+CjwvUmVsYXRpb25zaGlwcz5QSwMECgAAAAAAipXvXAAAAAAAAAAAAAAAAAUAAAB3b3JkL1BLAwQKAAAAAACKle9cFAIcjIgBAACIAQAAEQAAAHdvcmQvZG9jdW1lbnQueG1sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8dzpkb2N1bWVudCB4bWxuczp3PSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvd29yZHByb2Nlc3NpbmdtbC8yMDA2L21haW4iPgogIDx3OmJvZHk+CiAgICA8dzpwPjx3OnBQcj48dzpwU3R5bGUgdzp2YWw9IkhlYWRpbmcxIi8+PC93OnBQcj48dzpyPjx3OnQ+THlyYSBVSSBUZXN0IEZpeHR1cmU8L3c6dD48L3c6cj48L3c6cD4KICAgIDx3OnA+PHc6cj48dzp0PlRoaXMgaXMgYSB0aW55IGZpeHR1cmUgZG9jdW1lbnQgdXNlZCBieSB0aGUgdGVzdCBzdWl0ZSBhbmQgU3Rvcnlib29rIHN0b3JpZXMuPC93OnQ+PC93OnI+PC93OnA+CiAgPC93OmJvZHk+Cjwvdzpkb2N1bWVudD5QSwMECgAAAAAAipXvXAAAAAAAAAAAAAAAAAsAAAB3b3JkL19yZWxzL1BLAwQKAAAAAACKle9cg0lQnx8BAAAfAQAAHAAAAHdvcmQvX3JlbHMvZG9jdW1lbnQueG1sLnJlbHM8P3htbCB2ZXJzaW9uPSIxLjAiIGVuY29kaW5nPSJVVEYtOCIgc3RhbmRhbG9uZT0ieWVzIj8+CjxSZWxhdGlvbnNoaXBzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L3JlbGF0aW9uc2hpcHMiPgogIDxSZWxhdGlvbnNoaXAgSWQ9InJJZDEiIFR5cGU9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9vZmZpY2VEb2N1bWVudC8yMDA2L3JlbGF0aW9uc2hpcHMvc3R5bGVzIiBUYXJnZXQ9InN0eWxlcy54bWwiLz4KPC9SZWxhdGlvbnNoaXBzPlBLAwQKAAAAAACKle9c09qe1u4AAADuAAAADwAAAHdvcmQvc3R5bGVzLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04IiBzdGFuZGFsb25lPSJ5ZXMiPz4KPHc6c3R5bGVzIHhtbG5zOnc9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy93b3JkcHJvY2Vzc2luZ21sLzIwMDYvbWFpbiI+CiAgPHc6c3R5bGUgdzp0eXBlPSJwYXJhZ3JhcGgiIHc6c3R5bGVJZD0iSGVhZGluZzEiPjx3Om5hbWUgdzp2YWw9ImhlYWRpbmcgMSIvPjwvdzpzdHlsZT4KPC93OnN0eWxlcz5QSwECFAAKAAAAAACKle9cMaakuDoCAAA6AgAAEwAAAAAAAAAAAAAAAAAAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAAoAAAAAAIqV71wAAAAAAAAAAAAAAAAGAAAAAAAAAAAAEAAAAGsCAABfcmVscy9QSwECFAAKAAAAAACKle9cIBuG6i4BAAAuAQAACwAAAAAAAAAAAAAAAACPAgAAX3JlbHMvLnJlbHNQSwECFAAKAAAAAACKle9cAAAAAAAAAAAAAAAABQAAAAAAAAAAABAAAADmAwAAd29yZC9QSwECFAAKAAAAAACKle9cFAIcjIgBAACIAQAAEQAAAAAAAAAAAAAAAAAJBAAAd29yZC9kb2N1bWVudC54bWxQSwECFAAKAAAAAACKle9cAAAAAAAAAAAAAAAACwAAAAAAAAAAABAAAADABQAAd29yZC9fcmVscy9QSwECFAAKAAAAAACKle9cg0lQnx8BAAAfAQAAHAAAAAAAAAAAAAAAAADpBQAAd29yZC9fcmVscy9kb2N1bWVudC54bWwucmVsc1BLAQIUAAoAAAAAAIqV71zT2p7W7gAAAO4AAAAPAAAAAAAAAAAAAAAAAEIHAAB3b3JkL3N0eWxlcy54bWxQSwUGAAAAAAgACADgAQAAXQgAAAAA';

function consumerTypeContractSource() {
  return `import {
  preloadCharts,
  type LyraChartPreloadOptions,
  type LyraChartPreloadResult,
} from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';
import {
  loadChartJsWithAnnotationResult,
  loadChartJsWithDataLabelsResult,
  loadChartJsWithZoomResult,
  type ChartFeatureLoadResult,
  type ChartPluginCapability,
} from '@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js';
import {
  loadMarkdownAndSanitizer,
  type MarkdownDeps,
} from '@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js';
import { LyraMarkdown } from '@aceshooting/lyra-ui/components/conversation/markdown/markdown.class.js';
import { LyraDocxViewer } from '@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js';

const options = {
  boxPlot: true,
  dataLabels: true,
  zoom: true,
} satisfies LyraChartPreloadOptions;
const preload: Promise<LyraChartPreloadResult> = preloadCharts(options);
const features: Array<Promise<ChartFeatureLoadResult<ChartPluginCapability>>> = [
  loadChartJsWithAnnotationResult(),
  loadChartJsWithDataLabelsResult(),
  loadChartJsWithZoomResult(),
];
const markdown: Promise<MarkdownDeps> = loadMarkdownAndSanitizer();
const markdownElement = new LyraMarkdown();
markdownElement.content = '$x^2$';
markdownElement.math = true;
const docxElement = new LyraDocxViewer();
docxElement.src = 'https://example.test/minimal.docx';
void [preload, features, markdown, markdownElement, docxElement];
`;
}

function consumerNodeContractSource() {
  return `import { Buffer } from 'node:buffer';
import { MINIMAL_DOCX_BASE64 } from './fixtures.mjs';
import { loadChartModule } from '@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js';
import { preloadCharts } from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';

function requireCapability(condition, message) {
  if (!condition) throw new Error(message);
}

function unwrapDefault(module) {
  return module && typeof module === 'object' && 'default' in module ? module.default : module;
}

const chartModule = await loadChartModule();
requireCapability(chartModule && typeof chartModule.Chart === 'function', 'Lyra did not resolve Chart.js in Node.');
const boxPlotPreload = await preloadCharts({ boxPlot: true });
requireCapability(boxPlotPreload.core && boxPlotPreload.boxPlot, 'Public box-plot preload failed in Node.');
const featureLoader = await import('@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js');
requireCapability(typeof featureLoader.loadChartJsWithZoomResult === 'function', 'Chart feature loader is not server-importable.');
const markdownLoader = await import('@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js');
requireCapability(typeof markdownLoader.loadMarkdownAndSanitizer === 'function', 'Markdown loader is not server-importable.');
const docxClass = await import('@aceshooting/lyra-ui/components/viewers/docx-viewer/docx-viewer.class.js');
requireCapability(typeof docxClass.LyraDocxViewer === 'function', 'DOCX class route is not server-importable.');

const katex = unwrapDefault(await import('katex'));
requireCapability(typeof katex?.renderToString === 'function', 'KaTeX renderToString is unavailable.');
const math = katex.renderToString('x^2', { output: 'mathml', throwOnError: true });
requireCapability(math.includes('<math'), 'KaTeX did not produce MathML in Node.');

const markedModule = await import('marked');
requireCapability(typeof markedModule.Marked === 'function', 'Marked constructor is unavailable.');
const parsedMarkdown = await new markedModule.Marked().parse('# Peer profile');
requireCapability(parsedMarkdown.includes('<h1'), 'Marked did not parse Markdown in Node.');

const mammoth = unwrapDefault(await import('mammoth/mammoth.browser.js'));
requireCapability(typeof mammoth?.convertToHtml === 'function', 'Mammoth convertToHtml is unavailable.');
const bytes = Buffer.from(MINIMAL_DOCX_BASE64, 'base64');
const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const converted = await mammoth.convertToHtml({ arrayBuffer });
requireCapability(converted.value.includes('<h1>'), 'Mammoth did not convert the consumer-owned DOCX heading.');
requireCapability(converted.value.includes('<p>'), 'Mammoth did not convert the consumer-owned DOCX paragraph.');
requireCapability(Array.isArray(converted.messages) && converted.messages.length === 0, 'Mammoth emitted unexpected DOCX diagnostics.');

console.log('Node peer capabilities passed.');
`;
}

function consumerBrowserSource() {
  return `import { preloadCharts } from '@aceshooting/lyra-ui/components/charts/chart/chart-preload.js';
import { loadChartJs } from '@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js';
import { BoxPlotController, BoxAndWiskers } from '@sgratzl/chartjs-chart-boxplot';
import {
  loadChartJsWithAnnotationResult,
  loadChartJsWithDataLabelsResult,
  loadChartJsWithZoomResult,
} from '@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js';
import { loadMarkdownAndSanitizer } from '@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js';
import '@aceshooting/lyra-ui/components/lr-markdown.js';
import '@aceshooting/lyra-ui/components/lr-docx-viewer.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures.mjs';

declare global {
  interface Window {
    __LYRA_PEER_COMPATIBILITY__?: { status: 'running' | 'passed' | 'failed'; error?: string };
  }
}

function requireCapability(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function waitFor(predicate: () => boolean, message: string, timeout = 20_000): Promise<void> {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
  throw new Error(message);
}

function base64Bytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function checkCharts(): Promise<void> {
  const preload = await preloadCharts({
    boxPlot: true,
    dataLabels: true,
    zoom: true,
  });
  requireCapability(preload.core, 'Chart.js core preload failed.');
  requireCapability(preload.boxPlot, 'Box-plot preload failed.');
  requireCapability(preload.dataLabels, 'Data-label preload failed.');
  requireCapability(preload.zoom, 'Zoom preload failed.');

  const [core, annotation, dataLabels, zoom] = await Promise.all([
    loadChartJs(),
    loadChartJsWithAnnotationResult(),
    loadChartJsWithDataLabelsResult(),
    loadChartJsWithZoomResult(),
  ]);
  requireCapability(core, 'Chart.js core loader returned null.');
  requireCapability(annotation.kind === 'available' && annotation.plugin.id === 'annotation', 'Annotation capability has the wrong plugin identity.');
  requireCapability(dataLabels.kind === 'available' && dataLabels.plugin.id === 'datalabels', 'Data-label capability has the wrong plugin identity.');
  requireCapability(zoom.kind === 'available' && zoom.plugin.id === 'zoom', 'Zoom capability has the wrong plugin identity.');
  requireCapability(core.Chart.registry.getPlugin(annotation.plugin.id) === annotation.plugin, 'Annotation registration did not retain the exact loaded plugin.');
  requireCapability(core.Chart.registry.getPlugin(zoom.plugin.id) === zoom.plugin, 'Zoom registration did not retain the exact loaded plugin.');

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  document.body.append(canvas);
  const dataLabelSentinel = '__lyra_peer_datalabel__';
  let formatterCalls = 0;
  const chart = new core.Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['A', 'B'],
      datasets: [{ label: 'Values', data: [1, 3] }],
    },
    plugins: [dataLabels.plugin],
    options: {
      animation: false,
      responsive: false,
      plugins: {
        annotation: {
          annotations: {
            reviewedFloor: { type: 'line', yMin: 2, yMax: 2 },
          },
        },
        datalabels: {
          display: true,
          formatter: () => {
            formatterCalls += 1;
            return dataLabelSentinel;
          },
        },
        zoom: {
          pan: { enabled: false },
          zoom: { mode: 'x', wheel: { enabled: false } },
        },
      },
    },
  }) as unknown as {
    config: { plugins?: unknown[] };
    destroy(): void;
    draw(): void;
    isPluginEnabled(id: string): boolean;
    update(): void;
  };
  try {
    requireCapability(
      Array.isArray(chart.config.plugins) &&
        chart.config.plugins.length === 1 &&
        chart.config.plugins[0] === dataLabels.plugin,
      'Chart config did not retain the exact per-instance data-label plugin.',
    );
    requireCapability(chart.isPluginEnabled('datalabels'), 'Data-label plugin is not enabled on the live chart.');
    chart.update();
    requireCapability(formatterCalls > 0, 'Data-label formatter hook did not run during dataset update.');
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
    const context = canvas.getContext('2d');
    requireCapability(context, 'Chart.js did not expose a 2D rendering context.');
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    requireCapability(pixels.some((channel, index) => index % 4 === 3 && channel > 0), 'Chart.js produced a blank canvas.');
    const originalFillText = context.fillText;
    let labelDraws = 0;
    context.fillText = (text, x, y, maxWidth) => {
      if (text === dataLabelSentinel) labelDraws += 1;
      if (maxWidth === undefined) originalFillText.call(context, text, x, y);
      else originalFillText.call(context, text, x, y, maxWidth);
    };
    try {
      chart.draw();
      requireCapability(labelDraws > 0, 'Data-label afterDatasetsDraw hook did not render its sentinel.');
    } finally {
      context.fillText = originalFillText;
    }
  } finally {
    chart.destroy();
    canvas.remove();
  }

  const boxCanvas = document.createElement('canvas');
  boxCanvas.width = 320;
  boxCanvas.height = 180;
  document.body.append(boxCanvas);
  const summary = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
  requireCapability(
    core.Chart.registry.getController('boxplot') === BoxPlotController,
    'Box-plot registry did not retain the exact controller.',
  );
  requireCapability(
    core.Chart.registry.getElement('boxandwhiskers') === BoxAndWiskers,
    'Box-plot registry did not retain the exact element.',
  );
  const BoxChart = core.Chart as unknown as new (
    item: HTMLCanvasElement,
    config: unknown,
  ) => {
    destroy(): void;
    draw(): void;
    getDatasetMeta(index: number): {
      controller: { constructor: unknown; getParsed(index: number): Record<string, number> };
      data: Array<{
        constructor: unknown;
        draw(context: CanvasRenderingContext2D): void;
        height: number;
        inRange(x: number, y: number, useFinalPosition: boolean): boolean;
        width: number;
        x: number;
        y: number;
      }>;
    };
    update(mode?: string): void;
  };
  const boxChart = new BoxChart(boxCanvas, {
    type: 'boxplot',
    data: {
      labels: ['Reviewed'],
      datasets: [{ label: 'Distribution', data: [summary] }],
    },
    options: { animation: false, responsive: false },
  });
  try {
    boxChart.update('none');
    await new Promise((resolveFrame) => requestAnimationFrame(() => requestAnimationFrame(resolveFrame)));
    const meta = boxChart.getDatasetMeta(0);
    const controller = meta.controller;
    const element = meta.data[0];
    requireCapability(element, 'Box-plot chart produced no data element.');
    requireCapability(
      (BoxPlotController as unknown as { id: string }).id === 'boxplot',
      'Box-plot controller has the wrong registered id.',
    );
    requireCapability(
      (BoxAndWiskers as unknown as { id: string }).id === 'boxandwhiskers',
      'Box-plot element has the wrong registered id.',
    );
    requireCapability(controller.constructor === BoxPlotController, 'Box-plot chart used the wrong controller constructor.');
    requireCapability(element.constructor === BoxAndWiskers, 'Box-plot chart used the wrong element constructor.');
    const parsed = controller.getParsed(0);
    for (const [key, value] of Object.entries(summary)) {
      requireCapability(parsed[key] === value, 'Box-plot parsed value mismatch for ' + key + '.');
    }
    requireCapability(
      [element.x, element.y, element.width, element.height].every(Number.isFinite) &&
        element.width > 0 && element.height > 0,
      'Box-plot element has invalid geometry.',
    );
    requireCapability(element.inRange(element.x, element.y, true), 'Box-plot center did not hit its element.');
    let boxPlotDrawCalls = 0;
    const originalDraw = element.draw.bind(element);
    element.draw = (context) => {
      boxPlotDrawCalls += 1;
      originalDraw(context);
    };
    boxChart.draw();
    requireCapability(boxPlotDrawCalls > 0, 'Box-plot chart.draw() did not invoke the real element draw().');
  } finally {
    boxChart.destroy();
    boxCanvas.remove();
  }
}

async function checkMarkdownMathAndSanitization(): Promise<void> {
  const dependencies = await loadMarkdownAndSanitizer();
  requireCapability(dependencies.marked, 'Lyra did not resolve Marked in Chromium.');
  requireCapability(dependencies.DOMPurify, 'Lyra did not resolve DOMPurify in Chromium.');
  const parser = new dependencies.marked.Marked();
  const hostileSource = '# Safe\\n\\n<script>globalThis.__peerXss = true</script><img src="x" onerror="globalThis.__peerXss = true"><a href="javascript:alert(1)">bad</a>';
  const dirty = await parser.parse(hostileSource);
  const sanitized = dependencies.DOMPurify.sanitize(dirty);
  requireCapability(typeof sanitized === 'string', 'DOMPurify did not return sanitized text.');
  const clean = sanitized;
  requireCapability(clean.includes('<h1'), 'Sanitized Markdown lost its safe heading.');
  requireCapability(!/<script|onerror|javascript:/iu.test(clean), 'DOMPurify retained executable Markdown markup.');

  const hostileMarkdown = document.createElement('lr-markdown') as HTMLElement & {
    content: string;
    withoutSyntaxHighlighting: boolean;
    shadowRoot: ShadowRoot;
  };
  hostileMarkdown.content = hostileSource;
  hostileMarkdown.withoutSyntaxHighlighting = true;
  document.body.append(hostileMarkdown);
  await waitFor(
    () => hostileMarkdown.shadowRoot?.querySelector('[part="heading"]') !== null,
    'Lyra Markdown never rendered sanitized content.',
  );
  const hostileContent = hostileMarkdown.shadowRoot.querySelector('[part="content"]');
  requireCapability(
    !hostileContent?.querySelector('script, [onerror], a[href^="javascript:"]'),
    'Lyra Markdown retained executable markup after sanitization.',
  );
  await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  requireCapability(
    (globalThis as typeof globalThis & { __peerXss?: boolean }).__peerXss !== true,
    'Executable Markdown markup ran in Chromium.',
  );
  hostileMarkdown.remove();

  const markdown = document.createElement('lr-markdown') as HTMLElement & {
    content: string;
    withoutSyntaxHighlighting: boolean;
    math: boolean;
    shadowRoot: ShadowRoot;
  };
  markdown.content = '$x^2$';
  markdown.withoutSyntaxHighlighting = true;
  markdown.math = true;
  document.body.append(markdown);
  await waitFor(
    () => markdown.shadowRoot?.querySelector('[part="math"] math') !== null,
    'Lyra Markdown never rendered real KaTeX MathML.',
  );
  const math = markdown.shadowRoot.querySelector('[part="math"] math');
  requireCapability(math?.namespaceURI === 'http://www.w3.org/1998/Math/MathML', 'Rendered math is not MathML.');
  markdown.remove();
}

async function checkDocx(): Promise<void> {
  const bytes = base64Bytes(MINIMAL_DOCX_BASE64);
  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }));
  const viewer = document.createElement('lr-docx-viewer') as HTMLElement & {
    shadowRoot: ShadowRoot;
    src: string;
  };
  try {
    document.body.append(viewer);
    viewer.src = url;
    await waitFor(
      () =>
        viewer.shadowRoot?.querySelector('[part~="content"] h1') !== null ||
        viewer.shadowRoot?.querySelector('[part~="error"]') !== null,
      'Lyra DOCX viewer never settled.',
    );
    const error = viewer.shadowRoot.querySelector('[part~="error"]');
    requireCapability(!error, 'Lyra DOCX viewer failed: ' + (error?.textContent?.trim() ?? 'unknown error'));
    const content = viewer.shadowRoot.querySelector('[part~="content"]');
    requireCapability(content?.querySelector('h1')?.textContent?.includes('Lyra UI Test Fixture'), 'DOCX heading was not rendered.');
    requireCapability(content?.querySelector('p')?.textContent?.includes('tiny fixture document'), 'DOCX paragraph was not rendered.');
    requireCapability(!content?.querySelector('script, [onerror], [onclick]'), 'DOCX sanitization retained executable markup.');
  } finally {
    viewer.remove();
    URL.revokeObjectURL(url);
  }
}

async function run(): Promise<void> {
  await checkCharts();
  await checkMarkdownMathAndSanitization();
  await checkDocx();
}

window.__LYRA_PEER_COMPATIBILITY__ = { status: 'running' };
void run().then(
  () => {
    if (window.__LYRA_PEER_COMPATIBILITY__?.status === 'running') {
      window.__LYRA_PEER_COMPATIBILITY__ = { status: 'passed' };
    }
  },
  (error: unknown) => {
    window.__LYRA_PEER_COMPATIBILITY__ = {
      status: 'failed',
      error: error instanceof Error ? error.stack ?? error.message : String(error),
    };
  },
);
`;
}

function browserRunnerSource() {
  return `import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, relative, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { chromium } from 'playwright';

const root = resolve('dist');
const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.wasm', 'application/wasm'],
  ['.woff2', 'font/woff2'],
]);
const contractDeadline = Date.now() + ${BROWSER_CONTRACT_DEADLINE_MS};
function remainingContractTime(label) {
  const remaining = contractDeadline - Date.now();
  if (remaining <= 0) throw new Error('Chromium contract deadline expired before ' + label + '.');
  return remaining;
}

const server = createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname);
    const file = resolve(root, '.' + pathname);
    const fromRoot = relative(root, file);
    if (fromRoot.startsWith('..') || fromRoot.includes('..\\\\') || fromRoot === '') {
      response.writeHead(403).end('Forbidden');
      return;
    }
    const metadata = await stat(file);
    if (!metadata.isFile()) throw new Error('Not a file');
    response.writeHead(200, {
      'cache-control': 'no-store',
      'content-type': contentTypes.get(extname(file)) ?? 'application/octet-stream',
    });
    await pipeline(createReadStream(file), response);
  } catch (error) {
    if (!response.headersSent) response.writeHead(404).end('Not found');
    else response.destroy(error instanceof Error ? error : new Error(String(error)));
  }
});

await new Promise((resolveListen, rejectListen) => {
  const onError = (error) => {
    server.off('listening', onListening);
    rejectListen(error);
  };
  const onListening = () => {
    server.off('error', onError);
    resolveListen();
  };
  server.once('error', onError);
  server.once('listening', onListening);
  server.listen(0, '127.0.0.1');
});
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Static server did not expose a TCP port.');

const sockets = new Set();
server.on('connection', (socket) => {
  sockets.add(socket);
  socket.once('close', () => sockets.delete(socket));
});
function retainCleanupError(primary, cleanup) {
  if (primary && typeof primary === 'object' && Object.isExtensible(primary)) {
    const prior = primary.cleanupError;
    Object.defineProperty(primary, 'cleanupError', {
      configurable: true,
      value: prior === undefined
        ? cleanup
        : new AggregateError([prior, cleanup], 'Multiple browser-runner cleanup operations failed.'),
    });
  }
}
function describeFailure(value) {
  const detail = value instanceof Error ? value.stack ?? value.message : String(value);
  const aggregate = value instanceof AggregateError
    ? value.errors.map((error) => describeFailure(error)).join('\\n')
    : '';
  const cleanup = value && typeof value === 'object' ? value.cleanupError : undefined;
  return [detail, aggregate, cleanup === undefined ? '' : 'Cleanup failure:\\n' + describeFailure(cleanup)]
    .filter(Boolean)
    .join('\\n');
}
async function bounded(label, operation, timeout = 10_000) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, rejectTimeout) => {
        timer = setTimeout(() => rejectTimeout(new Error(label + ' timed out.')), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

let browserServer;
let browser;
let primaryError;
try {
  browserServer = await chromium.launchServer({
    headless: true,
    timeout: remainingContractTime('browser launch'),
  });
  browser = await chromium.connect(browserServer.wsEndpoint(), {
    timeout: remainingContractTime('browser connection'),
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(remainingContractTime('page setup'));
  page.on('console', (message) => console.log('[chromium ' + message.type() + '] ' + message.text()));
  page.on('pageerror', (error) => console.error('[chromium pageerror] ' + error.message));
  await page.goto('http://127.0.0.1:' + address.port + '/', {
    timeout: remainingContractTime('page navigation'),
    waitUntil: 'load',
  });
  await page.waitForFunction(
    () => {
      const result = globalThis.__LYRA_PEER_COMPATIBILITY__;
      return result != null && result.status !== 'running';
    },
    undefined,
    { timeout: remainingContractTime('capability settlement') },
  );
  const result = await page.evaluate(() => globalThis.__LYRA_PEER_COMPATIBILITY__);
  if (!result || result.status !== 'passed') {
    throw new Error('Chromium peer-capability check failed: ' + (result?.error ?? 'no result'));
  }
  console.log('Chromium peer capabilities passed.');
} catch (error) {
  primaryError = error;
} finally {
  let forceBrowserServer = false;
  if (browser) {
    try {
      await bounded('Chromium close', browser.close());
    } catch (cleanupError) {
      forceBrowserServer = true;
      if (!primaryError) primaryError = cleanupError;
      else retainCleanupError(primaryError, cleanupError);
    }
  }
  if (browserServer) {
    if (!forceBrowserServer) {
      try {
        await bounded('Chromium server close', browserServer.close());
      } catch (cleanupError) {
        forceBrowserServer = true;
        if (!primaryError) primaryError = cleanupError;
        else retainCleanupError(primaryError, cleanupError);
      }
    }
    if (forceBrowserServer) {
      console.error(
        'Browser runner failure before forced cleanup:\\n' + describeFailure(primaryError),
      );
      try {
        // This final owner-aware kill deliberately has no inner race. The outer
        // command deadline will terminate the still-live runner and its tree if
        // Playwright cannot settle its own cross-platform process cleanup.
        await browserServer.kill();
      } catch (cleanupError) {
        if (!primaryError) primaryError = cleanupError;
        else retainCleanupError(primaryError, cleanupError);
        console.error(describeFailure(primaryError));
        await new Promise(() => {});
      }
    }
  }
  try {
    const closePromise = new Promise((resolveClose, rejectClose) =>
      server.close((error) => (error ? rejectClose(error) : resolveClose())),
    );
    try {
      await bounded('Static server close', closePromise, 5_000);
    } catch (error) {
      server.closeAllConnections?.();
      for (const socket of sockets) socket.destroy();
      await Promise.race([closePromise.catch(() => {}), new Promise((resolveWait) => setTimeout(resolveWait, 100))]);
      throw error;
    }
  } catch (cleanupError) {
    if (!primaryError) primaryError = cleanupError;
    else retainCleanupError(primaryError, cleanupError);
  } finally {
    server.closeAllConnections?.();
    for (const socket of sockets) socket.destroy();
  }
}
if (primaryError) throw primaryError;
`;
}

function consumerPackageJson({ authority, packageManager, profile, tarballSpecifier }) {
  const dependencies = {
    '@aceshooting/lyra-ui': tarballSpecifier,
    ...profile.versions,
  };
  return {
    name: `lyra-peer-compatibility-${profile.id}-${packageManager}`,
    version: '0.0.0',
    private: true,
    type: 'module',
    engines: { node: '>=22.13.0 <23' },
    dependencies,
    devDependencies: {
      playwright: authority.toolchain.playwright,
      typescript: authority.toolchain.typescript,
      vite: authority.toolchain.vite,
    },
  };
}

export function createConsumerFileMap({
  authority,
  packageManager,
  profile,
  tarballSpecifier,
}) {
  const canonicalProfile = resolvePeerProfiles(authority).find(({ id }) => id === profile?.id);
  if (!canonicalProfile || JSON.stringify(canonicalProfile.versions) !== JSON.stringify(profile.versions)) {
    throw new Error(`Consumer profile ${JSON.stringify(profile?.id)} is not the resolved authority profile.`);
  }
  if (packageManager !== 'pnpm' && packageManager !== 'npm') {
    throw new Error(`Consumer package manager must be pnpm or npm; found ${JSON.stringify(packageManager)}.`);
  }
  let tarballUrl;
  try {
    tarballUrl = new URL(tarballSpecifier);
  } catch {
    throw new Error('Consumer tarball specifier must be one validated loopback HTTP URL.');
  }
  if (
    tarballUrl.protocol !== 'http:' ||
    tarballUrl.hostname !== '127.0.0.1' ||
    tarballUrl.username ||
    tarballUrl.password ||
    tarballUrl.search ||
    tarballUrl.hash ||
    !/^\/lyra-[a-f0-9-]+-[a-f0-9]{64}\.tgz$/u.test(tarballUrl.pathname)
  ) {
    throw new Error('Consumer tarball specifier must be one tokenized content-addressed loopback HTTP URL.');
  }

  const files = new Map([
    [
      '.npmrc',
      'audit=false\nauto-install-peers=false\nforce=false\nfund=false\nignore-scripts=true\nlegacy-peer-deps=false\nstrict-peer-dependencies=true\nstrict-peer-deps=true\n',
    ],
    [
      'index.html',
      '<!doctype html>\n<html lang="en"><head><meta charset="UTF-8"><title>Lyra peer compatibility</title></head><body><script>window.__LYRA_PEER_COMPATIBILITY__={status:"running"};window.addEventListener("error",function(event){window.__LYRA_PEER_COMPATIBILITY__={status:"failed",error:String(event.error&&event.error.stack||event.message)}});window.addEventListener("unhandledrejection",function(event){var reason=event.reason;window.__LYRA_PEER_COMPATIBILITY__={status:"failed",error:String(reason&&reason.stack||reason)}});</script><script type="module" src="/src/browser.ts"></script></body></html>\n',
    ],
    [
      'package.json',
      `${JSON.stringify(consumerPackageJson({ authority, packageManager, profile, tarballSpecifier }), null, 2)}\n`,
    ],
    ['scripts/run-browser.mjs', browserRunnerSource()],
    ['src/browser.ts', consumerBrowserSource()],
    ['src/fixtures.mjs', `export const MINIMAL_DOCX_BASE64 = ${JSON.stringify(DOCX_BASE64)};\n`],
    ['src/node-contract.mjs', consumerNodeContractSource()],
    ['src/type-contract.ts', consumerTypeContractSource()],
    [
      'tsconfig.json',
      `${JSON.stringify(
        {
          compilerOptions: {
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'Bundler',
            noEmit: true,
            skipLibCheck: false,
            strict: true,
            target: 'ES2022',
          },
          include: ['src/type-contract.ts'],
        },
        null,
        2,
      )}\n`,
    ],
    [
      'vite.config.mjs',
      `import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: true,
    outDir: 'dist',
    target: 'es2022',
  },
});
`,
    ],
  ]);
  return new Map([...files.entries()].sort(([left], [right]) => left.localeCompare(right)));
}
