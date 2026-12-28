import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../test/wtr-mouse.js';
import type { Engine3dHost } from '../../internal/engine-3d-loader.js';
import '../lr-csv-viewer.js';
import '../lr-svg-viewer.js';
import '../lr-model-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraSvgViewer } from '../lr-svg-viewer.js';
import type { LyraModelViewer } from '../lr-model-viewer.js';
import { modelEngineEnvironment, modelEngineLoader } from './model-viewer/model-viewer-loader.js';

const modelSource = 'data:text/plain,v%200%200%200%0Av%201%200%200%0Av%200%201%200%0Af%201%202%203';

async function assertHoverAndActiveOutlines(target: HTMLElement, label: string): Promise<void> {
  await hoverUntilMatched(target, `${label} never hovered`);
  await waitUntil(() => getComputedStyle(target).outlineStyle === 'solid', `${label} hover outline missing`);
  await sendMouse({ type: 'down' });
  try {
    await waitUntil(() => getComputedStyle(target).outlineStyle === 'double', `${label} active outline missing`);
  } finally {
    await sendMouse({ type: 'up' });
  }
  await settlePointer();
}

describe('viewer shared and model-viewer forced-colors cues', () => {
  it('paints forced-colors hover, active, and current cues for table-viewer-shared, region-highlight, and model-viewer', async () => {
    if (!(await enterForcedColors())) return;
    const originalFetch = window.fetch;
    const originalAvailable = modelEngineEnvironment.available;
    try {
      window.fetch = ((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('.csv')) {
          return Promise.resolve(new Response('Name,Role\nAda,Lead\nGrace,Staff\n', { status: 200 }));
        }
        return Promise.resolve(
          new Response(
            '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200"/></svg>',
            { status: 200 },
          ),
        );
      }) as typeof fetch;

      modelEngineEnvironment.available = () => true;
      modelEngineLoader.override(async () => ({
        createEngine: () => {
          let hostRef: Engine3dHost | undefined;
          return {
            contract: 1,
            async mount(container: HTMLElement, host: Engine3dHost) {
              hostRef = host;
              container.append(document.createElement('canvas'));
            },
            setData() {
              queueMicrotask(() => hostRef?.progress?.(36, 36));
            },
            setStyle() {},
            setCamera() {},
            fit: () => ({ yaw: 0, pitch: 0, distance: 10, target: { x: 0, y: 0, z: 0 } }),
            resize() {},
            dispose() {},
          };
        },
      }));

      const root = await fixture<HTMLDivElement>(html`<div style="display: grid; gap: 16px; padding: 16px;">
        <span id="hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></span>
        <lr-csv-viewer
          src="https://example.test/sample.csv"
          style="--lr-transition-interactive: none"
          .highlights=${[{ id: 'c1', anchor: { kind: 'cell-range', range: 'B1' }, label: 'Role' }]}
        ></lr-csv-viewer>
        <lr-svg-viewer
          src="https://example.test/sample.svg"
          style="--lr-transition-interactive: none"
          .highlights=${[
            { id: 'r1', label: 'Region one', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } } },
            { id: 'r2', label: 'Region two', anchor: { kind: 'region', rect: { x: 12, y: 12, width: 20, height: 20 } } },
          ]}
          .activeHighlightId=${'r2'}
        ></lr-svg-viewer>
        <lr-model-viewer
          src=${modelSource}
          format="obj"
          name="Triangle"
          style="--lr-transition-interactive: none"
        ></lr-model-viewer>
      </div>`);
      const hl = getComputedStyle(root.querySelector('#hl')!);
      const csv = root.querySelector<LyraCsvViewer>('lr-csv-viewer')!;
      const svg = root.querySelector<LyraSvgViewer>('lr-svg-viewer')!;
      const model = root.querySelector<LyraModelViewer>('lr-model-viewer')!;

      await waitUntil(
        () => csv.shadowRoot!.querySelector('[part="cell-highlight-action"]') !== null,
        'csv cell-highlight-action never rendered',
      );
      const cellAction = csv.shadowRoot!.querySelector<HTMLElement>('[part="cell-highlight-action"]')!;
      expect(cellAction.getBoundingClientRect().width).to.be.at.most(cellAction.parentElement!.clientWidth + 0.5);
      await assertHoverAndActiveOutlines(cellAction, 'table-viewer-shared cell-highlight-action');

      await waitUntil(
        () => svg.shadowRoot!.querySelectorAll('[part="region-highlight-action"]').length === 2,
        'svg region-highlight-action never rendered',
      );
      const regionActions = [...svg.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="region-highlight-action"]')];
      const currentAction = regionActions.find((action) => action.getAttribute('aria-current') === 'true')!;
      const restingAction = regionActions.find((action) => action !== currentAction)!;
      await assertHoverAndActiveOutlines(restingAction, 'region-highlight action');
      expect(getComputedStyle(currentAction).backgroundColor).to.equal(hl.backgroundColor);
      expect(getComputedStyle(currentAction).color).to.equal(hl.color);

      await waitUntil(
        () => model.shadowRoot!.querySelector('[part="viewport"]')?.hasAttribute('data-ready') === true,
        'model-viewer never became ready',
      );
      const control = model.shadowRoot!.querySelector<HTMLButtonElement>('[part="control"]:not(:disabled)')!;
      await assertHoverAndActiveOutlines(control, 'model-viewer control');
    } finally {
      modelEngineLoader.override(undefined);
      modelEngineEnvironment.available = originalAvailable;
      window.fetch = originalFetch;
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
