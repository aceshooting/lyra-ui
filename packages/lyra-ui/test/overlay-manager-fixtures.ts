import { LitElement, html as litHtml } from 'lit';

export function createOverlay(doc: Document, label: string) {
  const host = doc.createElement('section');
  host.dataset['overlay'] = label;
  const panel = doc.createElement('div');
  panel.tabIndex = -1;
  const first = doc.createElement('button');
  first.textContent = `${label} first`;
  const last = doc.createElement('button');
  last.textContent = `${label} last`;
  panel.append(first, last);
  host.append(panel);
  doc.body.append(host);
  return { host, panel, first, last };
}

export async function waitForCondition(read: () => boolean, message: string): Promise<void> {
  const started = performance.now();
  while (!read()) {
    if (performance.now() - started > 2000) throw new Error(`Timed out waiting for ${message}`);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

export class LateAutofocusProbe extends LitElement {
  protected override render() {
    return litHtml`<button autofocus>Late</button>`;
  }
}
