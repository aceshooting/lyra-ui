import { nextFrame } from '@open-wc/testing';
import { COMPONENTS } from './component-sample-data.js';
import '../src/all.js';
import '../src/components/lr-graph.js';
import '../src/components/lr-knowledge-graph-explorer.js';

export type SampleComponent = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };

export { COMPONENTS };

/** A new, unconnected component with its sample markup and data. */
export function createSample(tag: string): SampleComponent {
  const { attrs = '', body = '', props = {} } = COMPONENTS[tag]!;
  const host = document.createElement('div');
  host.innerHTML = `<${tag} ${attrs}>${body}</${tag}>`;
  return Object.assign(host.firstElementChild as SampleComponent, props);
}

const parts = (el: SampleComponent): number => el.shadowRoot!.querySelectorAll('[part]').length;

/** Waits for the component's pending renders and returns the number of its parts. */
export async function settled(el: SampleComponent): Promise<number> {
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;
  return parts(el);
}
