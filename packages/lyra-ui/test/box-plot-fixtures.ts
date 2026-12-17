import type { ChartJsModule } from '../src/components/charts/chart/chart-core-loader.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export function politeSink(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
}

export function politeTexts(doc: Document = document): string[] {
  const sink = politeSink(doc);
  return sink ? Array.from(sink.children).map((child) => child.textContent ?? '') : [];
}

export function fakeChartModule(register: (...items: unknown[]) => void): ChartJsModule {
  class FakeChart {
    static register(...items: unknown[]): void { register(...items); }
    constructor(_item: HTMLCanvasElement, _configuration: unknown) {}
  }
  return { Chart: FakeChart } as unknown as ChartJsModule;
}

export function fakeBoxPlotModule() {
  return {
    BoxPlotController: class {},
    BoxAndWiskers: class {},
  };
}

export function mediaQueryList(media: string, matches: boolean): MediaQueryList {
  return {
    matches,
    media,
    onchange: null,
    addEventListener(): void {},
    removeEventListener(): void {},
    addListener(): void {},
    removeListener(): void {},
    dispatchEvent: () => true,
  };
}
