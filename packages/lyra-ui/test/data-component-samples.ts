import { nextFrame } from '@open-wc/testing';
import { expectDevWarning } from './expected-dev-warnings.js';
import { DATA_COMPONENTS } from './data-component-sample-data.js';
import '../src/all.js';
import '../src/components/lr-chart.js';
import '../src/components/lr-scatter-chart.js';
import '../src/components/lr-histogram.js';
import '../src/components/lr-histogram-core.js';
import '../src/components/lr-box-plot.js';

// The optional qrcode peer is not served to the browser here, so its one-time warning is expected.
expectDevWarning('lyra-qr-code-peer-unavailable');

export type SampleComponent = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };

export { DATA_COMPONENTS };

/** A new, unconnected component with its sample markup and data. */
export function createDataSample(tag: string): SampleComponent {
  const { attrs = '', body = '', props = {}, prepare } = DATA_COMPONENTS[tag]!;
  const host = document.createElement('div');
  host.innerHTML = `<${tag} ${attrs}>${body}</${tag}>`;
  prepare?.(host.firstElementChild!);
  return Object.assign(host.firstElementChild as SampleComponent, props);
}

/** Gives a used component its sample data back, and opens it again when a use has closed it. */
export function restoreDataSample(el: SampleComponent, tag: string): void {
  const { attrs = '', props = {} } = DATA_COMPONENTS[tag]!;
  Object.assign(el, props);
  if (/^open\b/.test(attrs)) Reflect.set(el, 'open', true);
  el.requestUpdate();
}

/** Waits for the component's pending renders and returns the number of its parts. */
export async function settledParts(el: SampleComponent): Promise<number> {
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;
  return el.shadowRoot!.querySelectorAll('[part]').length;
}
